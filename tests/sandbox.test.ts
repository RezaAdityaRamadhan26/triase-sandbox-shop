import { beforeAll, afterAll, describe, expect, it, spyOn } from "bun:test";
import { handleHttpRequest } from "../src/index";
import { reportErrorToTriase } from "../src/lib/triase-webhook";

interface HealthResponseBody {
  status: string;
  service: string;
  pool: {
    activeConnections: number;
    poolLimit: number;
    waitingRequests: number;
  };
  workerConcurrency: number;
  notificationRetry: {
    maxAttempts: number;
    baseDelayMs: number;
    useExponentialBackoff: boolean;
  };
}

interface CheckoutResponseBody {
  orderId: string;
  customerRef: string;
  amount: number;
  status: string;
  connectionId: string;
}

interface NotifyResponseBody {
  messageId: string;
  recipient: string;
  orderId: string;
  attemptsUsed: number;
}

interface ErrorResponseBody {
  error: string;
  code: string;
  stack?: string;
  webhook?: {
    forwarded: boolean;
    reason?: string;
    incidentCode?: string;
  };
}

function createJsonRequest(path: string, body?: unknown, method = "POST"): Request {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(body);
  }
  return new Request(`http://localhost:4100${path}`, init);
}

describe("triase-sandbox-shop HTTP handler", () => {
  const keys = ["SANDBOX_DEMO_MODE", "SANDBOX_DEBUG_KEY", "TRIASE_API_URL"] as const;
  const saved = keys.map((key) => [key, process.env[key]] as const);
  beforeAll(() => {
    process.env.SANDBOX_DEMO_MODE = "true";
    process.env.SANDBOX_DEBUG_KEY = "";
    process.env.TRIASE_API_URL = "";
  });
  afterAll(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  it("checks actual pricing without creating a checkout or reporting an incident", async () => {
    const response = await handleHttpRequest(createJsonRequest("/health/checks/pricing", undefined, "GET"));
    const body = await response.json();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.subtotal).toBe(100_000);
    expect(body.cases).toHaveLength(3);
    expect(body.cases[0]).toMatchObject({ discount: 20_000, expected: 80_000, actual: 80_000, passed: true });
    expect(body.cases[1]).toMatchObject({ discount: 100_000, expected: 0, actual: 0, passed: true });
    const excess = body.cases[2];
    expect(excess).toMatchObject({ discount: 150_000, expected: 0 });
    if (excess.actual === 0) {
      expect(excess.passed).toBe(true);
      expect(response.status).toBe(200);
      expect(body).toMatchObject({ status: "PASSED", passed: 3 });
    } else {
      expect(excess).toMatchObject({ actual: null, passed: false, error: "RangeError" });
      expect(response.status).toBe(503);
      expect(body).toMatchObject({ status: "FAILED", passed: 2 });
    }
    expect(body.webhook).toBeUndefined();
    expect((await handleHttpRequest(createJsonRequest("/health", undefined, "GET"))).status).toBe(200);
  });

  it("returns 200 on GET /health with poolLimit 12 and workerConcurrency 12", async () => {
    const response = await handleHttpRequest(
      new Request("http://localhost:4100/health", { method: "GET" }),
    );
    const body = (await response.json()) as HealthResponseBody;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("triase-sandbox-shop");
    expect(body.pool.poolLimit).toBe(12);
    expect(body.workerConcurrency).toBe(12);
  });

  it("returns 200 with confirmed status on valid POST /api/checkout", async () => {
    const response = await handleHttpRequest(
      createJsonRequest("/api/checkout", {
        orderId: "ORD-2001",
        amount: 125000,
        customerRef: "CUST-2001",
      }),
    );
    const body = (await response.json()) as CheckoutResponseBody;

    expect(response.status).toBe(200);
    expect(body.status).toBe("confirmed");
    expect(body.orderId).toBe("ORD-2001");
    expect(body.amount).toBe(125000);
  });

  it("returns 400 on POST /api/checkout when amount is zero or negative", async () => {
    const response = await handleHttpRequest(
      createJsonRequest("/api/checkout", {
        orderId: "ORD-2002",
        amount: 0,
        customerRef: "CUST-2002",
      }),
    );
    const body = (await response.json()) as ErrorResponseBody;

    expect(response.status).toBe(400);
    expect(body.code).toBe("BAD_REQUEST");
  });

  it("returns 200 with attemptsUsed 1 on POST /api/notify with normal latency", async () => {
    const response = await handleHttpRequest(
      createJsonRequest("/api/notify", {
        recipient: "customer@example.com",
        orderId: "ORD-2001",
      }),
    );
    const body = (await response.json()) as NotifyResponseBody;

    expect(response.status).toBe(200);
    expect(body.attemptsUsed).toBe(1);
    expect(body.orderId).toBe("ORD-2001");
  });

  it("returns 500 POOL_EXHAUSTED on POST /debug/trigger-pool-exhaustion", async () => {
    const response = await handleHttpRequest(
      createJsonRequest("/debug/trigger-pool-exhaustion"),
    );
    const body = (await response.json()) as ErrorResponseBody;

    expect(response.status).toBe(500);
    expect(body.code).toBe("POOL_EXHAUSTED");
    expect(body.error).toContain("Pool.acquire() timed out");
  });

  it("returns 500 SMTP_RELAY_TIMEOUT on POST /debug/trigger-notify-storm", async () => {
    const response = await handleHttpRequest(
      createJsonRequest("/debug/trigger-notify-storm"),
    );
    const body = (await response.json()) as ErrorResponseBody;

    expect(response.status).toBe(500);
    expect(body.code).toBe("SMTP_RELAY_TIMEOUT");
    expect(body.error).toContain("SMTP relay handshake timed out");
  });
});

describe("TRIASE webhook reporter", () => {
  const incidentCode = "TR-1234-CHK";

  it.each([
    { item: { code: incidentCode } },
    { incidentCode },
    { data: { incidentCode } },
  ])("returns the incident code for response %j", async (payload) => {
    const envKeys = ["TRIASE_API_URL", "TRIASE_WEBHOOK_KEY"] as const;
    const originalEnv = envKeys.map((key) => [key, process.env[key]] as const);
    const fetchMock = spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(payload, { status: 201 }),
    );

    try {
      process.env.TRIASE_API_URL = "http://localhost:4000";
      process.env.TRIASE_WEBHOOK_KEY = "synthetic-test-key";

      const result = await reportErrorToTriase({
        serviceSlug: "checkout-api",
        title: "Synthetic checkout error",
        description: "Report fixture for the sandbox webhook.",
      });

      expect(result).toEqual({ forwarded: true, incidentCode });
    } finally {
      fetchMock.mockRestore();
      for (const [key, value] of originalEnv) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    }
  });
});
