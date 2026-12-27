import { createHash, timingSafeEqual } from "node:crypto";
import { debugScenarios, listDebugScenarios } from "./debug-scenarios";
import { checkPricing } from "./pricing-health";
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

function isDebugAuthorized(request: Request): boolean {
  const key = process.env.SANDBOX_DEBUG_KEY;
  if (!key) return true;

  const suppliedKey = request.headers.get("x-debug-key") ?? "";
  const expectedHash = createHash("sha256").update(key).digest();
  const suppliedHash = createHash("sha256").update(suppliedKey).digest();
  return timingSafeEqual(expectedHash, suppliedHash);
}

export async function handleHttpRequest(request: Request): Promise<Response> {
  const { requestId, startedAt } = startGatewayRequest();
  const url = new URL(request.url);
  const { pathname } = url;
  const scenario = debugScenarios.find(({ method, path }) => method === request.method && path === pathname);

  try {
    if (pathname.startsWith("/debug/") && !isDebugAuthorized(request)) {
      return createJsonResponse(
        { error: "Unauthorized debug request", code: "UNAUTHORIZED" },
        401,
        requestId,
        getElapsedMs(startedAt),
      );
    }

    if (request.method === "GET" && pathname === "/debug/scenarios") {
      return createJsonResponse(listDebugScenarios(), 200, requestId, getElapsedMs(startedAt));
    }
    if (request.method === "GET" && pathname === "/health/checks/pricing") {
      const result = checkPricing();
      const status = result.status === "PASSED" ? 200 : 503;
      const response = createJsonResponse(result, status, requestId, getElapsedMs(startedAt));
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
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

      if (scenario) {
        const data = await scenario.run();
        return createJsonResponse(data, 200, requestId, getElapsedMs(startedAt));
      }
    }

    throw new Error(`Route not found: ${request.method} ${pathname}`);
  } catch (error) {
    const mapped = { ...mapErrorToHttp(error), ...scenario?.failure };
    if (mapped.status >= 500) {
      recordGatewayFailure();
    }

    const shouldReportWebhook =
      pathname === "/api/checkout" ||
      pathname === "/api/notify" ||
      pathname === "/debug/trigger-pool-exhaustion" ||
      pathname === "/debug/trigger-notify-storm";

    let webhook: TriaseWebhookResult | undefined;
    if (scenario?.failure) {
      webhook = await reportErrorToTriase({
        serviceSlug: scenario.serviceSlug,
        title: scenario.name,
        description: mapped.message,
        stackTrace: mapped.stack,
      });
    } else if (shouldReportWebhook) {
      webhook = await reportTimeoutIfApplicable(pathname, mapped.code, mapped.message, mapped.stack);
    }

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
