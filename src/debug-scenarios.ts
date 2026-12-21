import { dispatchRoute } from "./server";
import { fetchUpstreamGateway } from "./services/gateway";
import { parseBearerPayload } from "./services/auth-token";
import { transferLedgerBalance } from "./services/ledger";
import { calculateOrderTotal } from "./services/pricing";
import { processPaymentSettlement } from "./workers/settlement";

interface DebugScenario {
  name: string;
  serviceSlug: string;
  method: "POST";
  path: string;
  summary: string;
  run: () => unknown | Promise<unknown>;
  failure?: { status: number; code: string };
}

async function runPoolExhaustionScenario(): Promise<never> {
  const batchIds = Array.from({ length: 12 }, (_, index) => `STL-DBG-${index + 1}`);
  const settlementPromise = dispatchRoute("/internal/settlements", { batchIds });

  try {
    await dispatchRoute("/api/checkout", {
      orderId: "ORD-771",
      amount: 199000,
      customerRef: "CUST-DBG-771",
    });
    throw new Error("Expected pool exhaustion TimeoutError was not triggered");
  } finally {
    await settlementPromise.catch(() => undefined);
  }
}

async function runNotifyStormScenario(): Promise<never> {
  await dispatchRoute("/api/notify", {
    recipient: "client.demo@triase.demo",
    orderId: "ORD-820",
    simulatedRelayLatencyMs: 5000,
  });
  throw new Error("Expected SMTP relay TimeoutError was not triggered");
}

async function runLedgerDeadlockScenario() {
  const runId = crypto.randomUUID();
  const accountA = `${runId}:A`;
  const accountB = `${runId}:B`;
  const results = await Promise.allSettled([
    transferLedgerBalance(accountA, accountB, 10),
    transferLedgerBalance(accountB, accountA, 10),
  ]);

  for (const result of results) {
    if (result.status === "rejected") throw result.reason;
  }

  return { status: "transferred" };
}

export const debugScenarios: readonly DebugScenario[] = [
  {
    name: "Database Pool Exhaustion",
    serviceSlug: "checkout-api",
    method: "POST",
    path: "/debug/trigger-pool-exhaustion",
    summary: "Pool acquisition times out after settlement workers consume every connection.",
    run: runPoolExhaustionScenario,
  },
  {
    name: "SMTP Notification Retry Storm",
    serviceSlug: "notification-service",
    method: "POST",
    path: "/debug/trigger-notify-storm",
    summary: "Notification retries exhaust the SMTP relay handshake timeout.",
    run: runNotifyStormScenario,
  },
  {
    name: "Gateway Upstream Timeout",
    serviceSlug: "edge-gateway",
    method: "POST",
    path: "/debug/trigger-gateway-timeout",
    summary: "A 40ms upstream deadline expires before the 120ms upstream can respond.",
    run: fetchUpstreamGateway,
    failure: { status: 504, code: "GATEWAY_TIMEOUT" },
  },
  {
    name: "Malformed Auth Token Crash",
    serviceSlug: "edge-gateway",
    method: "POST",
    path: "/debug/trigger-auth-crash",
    summary: "A malformed bearer payload reaches JSON.parse without validation.",
    run: () => parseBearerPayload("Bearer header.bm90LWpzb24.signature"),
    failure: { status: 500, code: "AUTH_TOKEN_CRASH" },
  },
  {
    name: "Payment Settlement Null Pointer & Missing Idempotency",
    serviceSlug: "payments-worker",
    method: "POST",
    path: "/debug/trigger-settlement-crash",
    summary: "Missing merchant metadata crashes settlement; repeated idempotency keys are unchecked.",
    run: () => processPaymentSettlement({
      paymentId: "PAY-DBG-001",
      amount: 125000,
      idempotencyKey: "settlement-demo-001",
      metadata: null,
    }),
    failure: { status: 500, code: "SETTLEMENT_CRASH" },
  },
  {
    name: "Checkout Pricing Negative Total Bug",
    serviceSlug: "checkout-api",
    method: "POST",
    path: "/debug/trigger-pricing-bug",
    summary: "Stacked coupons exceed the subtotal, producing a negative order total.",
    run: () => ({ total: calculateOrderTotal(100000, [60000, 50000]) }),
    failure: { status: 500, code: "NEGATIVE_CHECKOUT_TOTAL" },
  },
  {
    name: "Database Ledger Deadlock",
    serviceSlug: "db-primary",
    method: "POST",
    path: "/debug/trigger-db-deadlock",
    summary: "Opposite-direction transfers acquire ledger account locks in inconsistent order.",
    run: runLedgerDeadlockScenario,
    failure: { status: 503, code: "LEDGER_DEADLOCK" },
  },
];

export function listDebugScenarios() {
  return debugScenarios.map(({ name, serviceSlug, method, path, summary }) => ({
    name, serviceSlug, method, path, summary,
  }));
}
