import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { handleHttpRequest } from "../src/index";
import { transferLedgerBalance } from "../src/services/ledger";

const scenarios = [
  {
    path: "/debug/trigger-gateway-timeout", status: 504, code: "GATEWAY_TIMEOUT",
    serviceSlug: "edge-gateway", source: "src/services/gateway.ts",
    error: "Upstream gateway timed out after 40ms", errorType: "GatewayTimeoutError",
  },
  {
    path: "/debug/trigger-auth-crash", status: 500, code: "AUTH_TOKEN_CRASH",
    serviceSlug: "edge-gateway", source: "src/services/auth-token.ts",
    error: "", errorType: "SyntaxError",
  },
  {
    path: "/debug/trigger-settlement-crash", status: 500, code: "SETTLEMENT_CRASH",
    serviceSlug: "payments-worker", source: "src/workers/settlement.ts",
    error: "merchantCode", errorType: "TypeError",
  },
  {
    path: "/debug/trigger-pricing-bug", status: 500, code: "NEGATIVE_CHECKOUT_TOTAL",
    serviceSlug: "checkout-api", source: "src/services/pricing.ts",
    error: "Calculated checkout total cannot be negative", errorType: "RangeError",
  },
  {
    path: "/debug/trigger-db-deadlock", status: 503, code: "LEDGER_DEADLOCK",
    serviceSlug: "db-primary", source: "src/services/ledger.ts",
    error: "PostgresError: deadlock detected on ledger_accounts", errorType: "DeadlockError",
  },
] as const;

const allTriggers = [
  "/debug/trigger-pool-exhaustion",
  "/debug/trigger-notify-storm",
  ...scenarios.map(({ path }) => path),
];

const envKeys = ["TRIASE_API_URL", "TRIASE_WEBHOOK_KEY", "SANDBOX_DEBUG_KEY", "SANDBOX_DEMO_MODE"] as const;
const reports: { path: string; key: string | null; body: Record<string, unknown> }[] = [];
const webhookKey = "synthetic-reporter-test-key";
const debugKey = "synthetic-debug-test-key";
const incidentCode = "TR-TEST-NEW";

let webhookServer: ReturnType<typeof Bun.serve>;
let sandboxServer: ReturnType<typeof Bun.serve>;
let originalEnv: (readonly [typeof envKeys[number], string | undefined])[];

function request(path: string, method = "GET", key?: string) {
  return fetch(new URL(path, sandboxServer.url), {
    method,
    headers: key === undefined ? undefined : { "x-debug-key": key },
  });
}

beforeAll(() => {
  originalEnv = envKeys.map((key) => [key, process.env[key]] as const);
  webhookServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      reports.push({
        path: new URL(req.url).pathname,
        key: req.headers.get("x-webhook-key"),
        body: await req.json() as Record<string, unknown>,
      });
      return Response.json({ item: { code: incidentCode } }, { status: 201 });
    },
  });
  process.env.TRIASE_API_URL = webhookServer.url.origin;
  process.env.TRIASE_WEBHOOK_KEY = webhookKey;
  process.env.SANDBOX_DEMO_MODE = "true";
  process.env.SANDBOX_DEBUG_KEY = "";
  sandboxServer = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handleHttpRequest });
});

afterAll(() => {
  sandboxServer?.stop(true);
  webhookServer?.stop(true);
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("production error demo scenarios", () => {
  it("checks out using server coupons and reports pricing failures without exposing internals", async () => {
    process.env.SANDBOX_DEMO_MODE = "false";
    const before = reports.length;
    const checkout = (couponCodes: unknown) => fetch(new URL("/api/checkout", sandboxServer.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orderId: "test", customerRef: "customer", amount: 100000, couponCodes }),
    });
    try {
      expect((await request("/debug/scenarios")).status).toBe(404);
      for (const path of allTriggers) expect((await request(path, "POST")).status).toBe(404);
      expect((await (await checkout(["HEMAT60"])).json()).amount).toBe(40000);
      for (const invalid of [["unknown"], ["HEMAT50", "HEMAT50"], [1], null]) {
        expect((await checkout(invalid)).status).toBe(400);
      }
      expect(reports.length).toBe(before);
      const response = await checkout(["HEMAT60", "HEMAT50"]);
      const body = await response.json();
      if (response.ok) {
        expect(body.amount).toBe(0);
        expect(reports.length).toBe(before);
      } else {
        expect(response.status).toBe(500);
        expect(body.code).toBe("NEGATIVE_CHECKOUT_TOTAL");
        expect(body.stack).toBeUndefined();
        expect(body.webhook).toBeUndefined();
        expect(reports.length).toBe(before + 1);
        expect(reports.at(-1)?.body.serviceSlug).toBe("checkout-api");
        expect(String(reports.at(-1)?.body.stackTrace).replaceAll("\\", "/")).toContain("src/services/pricing.ts");
      }
    } finally {
      process.env.SANDBOX_DEMO_MODE = "true";
    }
  });

  it.each(scenarios)("$path verifies the demo failure or recovered pricing response", async (scenario) => {
    const before = reports.length;
    const response = await request(scenario.path, "POST");
    // The demo branch reproduces the crash. A pricing fix must return a zero total.
    const isPricing = scenario.path === "/debug/trigger-pricing-bug";
    if (isPricing && (response.status === 200 || process.env.TRIASE_EXPECT_PRICING_RECOVERY === "1")) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ total: 0 });
      expect(reports).toHaveLength(before);
      expect((await request("/health")).status).toBe(200);
      return;
    }

    const body = await response.json() as { error: string; code: string; stack: string; webhook: unknown };
    expect(response.status).toBe(scenario.status);
    expect(body.code).toBe(scenario.code);
    expect(body.error).toBeTruthy();
    if (scenario.error) expect(body.error).toContain(scenario.error);
    expect(body.stack).toContain(scenario.errorType);
    expect(body.stack.replace(/\\/g, "/")).toContain(`${scenario.source}:`);
    expect(body.webhook).toEqual({ forwarded: true, incidentCode });
    expect(reports).toHaveLength(before + 1);
    expect(reports[before]).toEqual({
      path: "/api/incidents/report",
      key: webhookKey,
      body: {
        serviceSlug: scenario.serviceSlug,
        title: expect.any(String),
        description: body.error,
        stackTrace: body.stack,
        affectedRequests: 1,
      },
    });

    const health = await request("/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: "ok" });
  });

  it("lists all seven scenarios with their trigger metadata", async () => {
    const response = await request("/debug/scenarios");
    expect(response.status).toBe(200);
    const catalog = await response.json() as {
      name: string; serviceSlug: string; method: string; path: string; summary: string;
    }[];
    expect(catalog).toHaveLength(7);
    expect(catalog.map(({ path }) => path).sort()).toEqual([...allTriggers].sort());
    for (const entry of catalog) {
      expect(typeof entry.name).toBe("string");
      expect(typeof entry.serviceSlug).toBe("string");
      expect(entry.method).toBe("POST");
      expect(typeof entry.summary).toBe("string");
      const scenario = scenarios.find(({ path }) => path === entry.path);
      if (scenario) expect(entry.serviceSlug).toBe(scenario.serviceSlug);
    }
    expect(catalog.find(({ path }) => path === allTriggers[0])?.serviceSlug).toBe("checkout-api");
    expect(catalog.find(({ path }) => path === allTriggers[1])?.serviceSlug).toBe("notification-service");
  });

  it("protects every debug route with an optional key and keeps health public", async () => {
    process.env.SANDBOX_DEBUG_KEY = debugKey;
    const before = reports.length;
    try {
      for (const path of ["/debug/scenarios", ...allTriggers]) {
        const method = path === "/debug/scenarios" ? "GET" : "POST";
        expect((await request(path, method)).status).toBe(401);
        expect((await request(path, method, "wrong-key")).status).toBe(401);
      }
      expect(reports).toHaveLength(before);
      expect((await request("/debug/scenarios", "GET", debugKey)).status).toBe(200);
      expect((await request(scenarios[0].path, "POST", debugKey)).status).toBe(504);
      expect(reports).toHaveLength(before + 1);
      expect((await request("/health")).status).toBe(200);
    } finally {
      process.env.SANDBOX_DEBUG_KEY = "";
    }
    expect((await request("/debug/scenarios")).status).toBe(200);
  });

  it("can reproduce ledger contention repeatedly while health stays available", async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await request("/debug/trigger-db-deadlock", "POST");
      expect(response.status).toBe(503);
      expect((await request("/health")).status).toBe(200);
    }
  });
});

it("releases ledger account locks after opposite-direction transfers fail", async () => {
  const a = "unit-ledger-A";
  const b = "unit-ledger-B";
  const outcomes = await Promise.allSettled([
    transferLedgerBalance(a, b, 10),
    transferLedgerBalance(b, a, 10),
  ]);
  expect(outcomes.some(({ status }) => status === "rejected")).toBe(true);
  expect(await transferLedgerBalance(a, b, 10)).toMatchObject({ status: "transferred" });
});
