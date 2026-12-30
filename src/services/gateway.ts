export const UPSTREAM_TIMEOUT_MS = 5000;
const UPSTREAM_LATENCY_MS = 120;

export class GatewayTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GatewayTimeoutError";
  }
}

export async function fetchUpstreamGateway(): Promise<{ status: "ok" }> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let upstream: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      new Promise<{ status: "ok" }>((resolve) => {
        upstream = setTimeout(() => resolve({ status: "ok" }), UPSTREAM_LATENCY_MS);
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          reject(new GatewayTimeoutError(`Upstream gateway timed out after ${UPSTREAM_TIMEOUT_MS}ms`));
        }, UPSTREAM_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
    clearTimeout(upstream);
  }
}
