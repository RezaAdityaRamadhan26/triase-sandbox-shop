import { CheckoutPricingError } from "../checkout";
import { TimeoutError } from "../db/pool";

export type GatewayErrorCode =
  | "NEGATIVE_CHECKOUT_TOTAL"
  | "BAD_REQUEST"
  | "NOT_FOUND"
  | "POOL_EXHAUSTED"
  | "SMTP_RELAY_TIMEOUT"
  | "INTERNAL_ERROR";

export interface MappedGatewayError {
  readonly status: number;
  readonly code: GatewayErrorCode;
  readonly message: string;
  readonly stack?: string;
}

export interface GatewayMetrics {
  readonly totalRequests: number;
  readonly failedRequests: number;
  readonly lastErrorAt: string | null;
}

let requestSequence = 0;
let totalRequests = 0;
let failedRequests = 0;
let lastErrorAt: string | null = null;

export function generateRequestId(): string {
  requestSequence += 1;
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `req_${requestSequence.toString(36)}_${randomSuffix}`;
}

export function startGatewayRequest(): { requestId: string; startedAt: number } {
  totalRequests += 1;
  return {
    requestId: generateRequestId(),
    startedAt: performance.now(),
  };
}

export function getElapsedMs(startedAt: number): number {
  return Math.round((performance.now() - startedAt) * 100) / 100;
}

export function recordGatewayFailure(): void {
  failedRequests += 1;
  lastErrorAt = new Date().toISOString();
}

export function getGatewayMetrics(): GatewayMetrics {
  return {
    totalRequests,
    failedRequests,
    lastErrorAt,
  };
}

export function mapErrorToHttp(error: unknown): MappedGatewayError {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  if (error instanceof CheckoutPricingError) {
    return { status: 500, code: "NEGATIVE_CHECKOUT_TOTAL", message, stack };
  }

  if (
    error instanceof TypeError ||
    error instanceof RangeError ||
    message.startsWith("Invalid ")
  ) {
    return {
      status: 400,
      code: "BAD_REQUEST",
      message,
      stack,
    };
  }

  if (message.startsWith("Route not found")) {
    return {
      status: 404,
      code: "NOT_FOUND",
      message,
      stack,
    };
  }

  if (error instanceof TimeoutError || (error instanceof Error && error.name === "TimeoutError")) {
    const code: GatewayErrorCode = message.includes("SMTP")
      ? "SMTP_RELAY_TIMEOUT"
      : "POOL_EXHAUSTED";

    return {
      status: 500,
      code,
      message,
      stack,
    };
  }

  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message,
    stack,
  };
}

export function createJsonResponse(
  payload: unknown,
  status: number,
  requestId: string,
  durationMs: number,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-request-id": requestId,
      "x-response-time-ms": String(durationMs),
    },
  });
}
