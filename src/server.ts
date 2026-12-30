import { type CheckoutPayload, handleCheckoutRequest } from "./checkout";
import { processNotificationJob } from "./services/notification";
import { processSettlementBatch } from "./workers/payments";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseCheckoutPayload(payload: unknown): CheckoutPayload {
  if (
    !isRecord(payload) ||
    typeof payload.orderId !== "string" ||
    typeof payload.amount !== "number" ||
    (payload.couponCodes !== undefined && (
      !Array.isArray(payload.couponCodes) ||
      payload.couponCodes.length > 2 ||
      !payload.couponCodes.every((code) => typeof code === "string")
    )) ||
    typeof payload.customerRef !== "string"
  ) {
    throw new TypeError("Malformed checkout payload");
  }

  return {
    orderId: payload.orderId,
    amount: payload.amount,
    couponCodes: payload.couponCodes,
    customerRef: payload.customerRef,
  };
}

function parseNotificationPayload(payload: unknown): {
  recipient: string;
  orderId: string;
  simulatedRelayLatencyMs?: number;
} {
  if (
    !isRecord(payload) ||
    typeof payload.recipient !== "string" ||
    typeof payload.orderId !== "string"
  ) {
    throw new TypeError("Malformed notification payload");
  }

  const simulatedRelayLatencyMs =
    process.env.SANDBOX_DEMO_MODE === "true" && typeof payload.simulatedRelayLatencyMs === "number"
      ? payload.simulatedRelayLatencyMs
      : undefined;

  return {
    recipient: payload.recipient,
    orderId: payload.orderId,
    simulatedRelayLatencyMs,
  };
}

function parseSettlementPayload(payload: unknown): string[] {
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.batchIds) ||
    !payload.batchIds.every((item): item is string => typeof item === "string")
  ) {
    throw new TypeError("Malformed settlement batch payload");
  }

  return payload.batchIds;
}

export async function dispatchRoute(
  path: string,
  payload: unknown,
): Promise<unknown> {
  switch (path) {
    case "/api/checkout":
      return handleCheckoutRequest(parseCheckoutPayload(payload));
    case "/api/notify":
      return processNotificationJob(parseNotificationPayload(payload));
    case "/internal/settlements":
      return processSettlementBatch(parseSettlementPayload(payload));
    default:
      throw new Error(`Route not found: ${path}`);
  }
}
