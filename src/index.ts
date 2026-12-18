import { Pool } from "./db/pool";
import {
  createJsonResponse,
  getElapsedMs,
  getGatewayMetrics,
  mapErrorToHttp,
  recordGatewayFailure,
  startGatewayRequest,
} from "./gateway/edge";
import { reportErrorToTriase, type TriaseWebhookResult } from "./lib/triase-webhook";
import { dispatchRoute } from "./server";
import { NOTIFICATION_RETRY_CONFIG } from "./services/notification";
import { PAYMENT_WORKER_CONCURRENCY } from "./workers/payments";

async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new TypeError("Invalid JSON request body");
  }
}

async function reportTimeoutIfApplicable(
  pathname: string,
  code: string,
  message: string,
  stack?: string,
): Promise<TriaseWebhookResult | undefined> {
  if (code !== "POOL_EXHAUSTED" && code !== "SMTP_RELAY_TIMEOUT") {
    return undefined;
  }

  const isNotify = pathname.includes("notify");
  return reportErrorToTriase({
    serviceSlug: isNotify ? "notification-service" : "checkout-api",
    title: isNotify
      ? "SMTP relay handshake timeout during notification retries"
      : "Database connection pool exhausted during checkout",
    description: message,
    stackTrace: stack,
    affectedRequests: isNotify ? NOTIFICATION_RETRY_CONFIG.maxAttempts : PAYMENT_WORKER_CONCURRENCY,
  });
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

export async function handleHttpRequest(request: Request): Promise<Response> {
  const { requestId, startedAt } = startGatewayRequest();
  const url = new URL(request.url);
  const { pathname } = url;

  try {
    if (request.method === "GET" && pathname === "/health") {
      return createJsonResponse(
        {
          status: "ok",
          service: "triase-sandbox-shop",
          pool: Pool.getStats(),
          workerConcurrency: PAYMENT_WORKER_CONCURRENCY,
          notificationRetry: NOTIFICATION_RETRY_CONFIG,
          gatewayMetrics: getGatewayMetrics(),
        },
        200,
        requestId,
        getElapsedMs(startedAt),
      );
    }

    if (request.method === "POST") {
      if (pathname === "/api/checkout") {
        const body = await parseJsonBody(request);
        const data = await dispatchRoute("/api/checkout", body);
        return createJsonResponse(data, 200, requestId, getElapsedMs(startedAt));
      }

      if (pathname === "/api/notify") {
        const body = await parseJsonBody(request);
        const data = await dispatchRoute("/api/notify", body);
        return createJsonResponse(data, 200, requestId, getElapsedMs(startedAt));
      }

      if (pathname === "/internal/settlements") {
        const body = await parseJsonBody(request);
        const data = await dispatchRoute("/internal/settlements", body);
        return createJsonResponse(data, 200, requestId, getElapsedMs(startedAt));
      }

      if (pathname === "/debug/trigger-pool-exhaustion") {
        await runPoolExhaustionScenario();
      }

      if (pathname === "/debug/trigger-notify-storm") {
        await runNotifyStormScenario();
      }
    }

    throw new Error(`Route not found: ${request.method} ${pathname}`);
  } catch (error) {
    const mapped = mapErrorToHttp(error);
    if (mapped.status >= 500) {
      recordGatewayFailure();
    }

    const shouldReportWebhook =
      pathname === "/api/checkout" ||
      pathname === "/api/notify" ||
      pathname === "/debug/trigger-pool-exhaustion" ||
      pathname === "/debug/trigger-notify-storm";

    const webhook = shouldReportWebhook
      ? await reportTimeoutIfApplicable(pathname, mapped.code, mapped.message, mapped.stack)
      : undefined;

    const responseBody: Record<string, unknown> = {
      error: mapped.message,
      code: mapped.code,
      requestId,
    };

    if (mapped.status >= 500) {
      responseBody.stack = mapped.stack;
    }

    if (webhook !== undefined) {
      responseBody.webhook = webhook;
    }

    return createJsonResponse(
      responseBody,
      mapped.status,
      requestId,
      getElapsedMs(startedAt),
    );
  }
}

export function createSandboxServer(port = Number(process.env.PORT ?? 4100)) {
  return Bun.serve({
    port,
    fetch: handleHttpRequest,
  });
}

if (import.meta.main) {
  const server = createSandboxServer();
  console.log(`triase-sandbox-shop listening on http://localhost:${server.port}`);
}
