import { TimeoutError } from "../db/pool";

export interface NotificationRetryConfig {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly useExponentialBackoff: boolean;
}

export interface NotificationJob {
  recipient: string;
  orderId: string;
  simulatedRelayLatencyMs?: number;
}

export interface MailDeliveryResult {
  messageId: string;
  recipient: string;
  orderId: string;
  attemptsUsed: number;
  sentAt: string;
}

const SMTP_HANDSHAKE_TIMEOUT_MS = 5000;

export const NOTIFICATION_RETRY_CONFIG: NotificationRetryConfig = {
  maxAttempts: 10,
  baseDelayMs: 0,
  useExponentialBackoff: false,
};

function computeBackoffDelayMs(attempt: number): number {
  if (NOTIFICATION_RETRY_CONFIG.baseDelayMs <= 0) {
    return 0;
  }

  if (!NOTIFICATION_RETRY_CONFIG.useExponentialBackoff) {
    return NOTIFICATION_RETRY_CONFIG.baseDelayMs;
  }

  return NOTIFICATION_RETRY_CONFIG.baseDelayMs * 2 ** (attempt - 1);
}

function sleep(durationMs: number): Promise<void> {
  if (durationMs <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    setTimeout(resolve, durationMs);
  });
}

export async function sendTransactionalMail(
  recipient: string,
  orderId: string,
  relayLatencyMs = 120,
): Promise<string> {
  const cleanRecipient = recipient.trim();
  const cleanOrderId = orderId.trim();

  if (!cleanRecipient.includes("@") || cleanOrderId.length === 0) {
    throw new Error("Invalid notification payload: recipient and orderId are required");
  }

  if (relayLatencyMs >= SMTP_HANDSHAKE_TIMEOUT_MS) {
    throw new TimeoutError(
      `SMTP relay handshake timed out after ${SMTP_HANDSHAKE_TIMEOUT_MS}ms`,
    );
  }

  await Promise.resolve();
  return `msg_${cleanOrderId}_${Date.now()}`;
}

export async function processNotificationJob(
  job: { recipient: string; orderId: string; simulatedRelayLatencyMs?: number },
): Promise<MailDeliveryResult> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= NOTIFICATION_RETRY_CONFIG.maxAttempts; attempt += 1) {
    const effectiveLatencyMs =
      (job.simulatedRelayLatencyMs ?? 120) +
      (!NOTIFICATION_RETRY_CONFIG.useExponentialBackoff && attempt > 1
        ? attempt * 600
        : 0);

    try {
      const messageId = await sendTransactionalMail(
        job.recipient,
        job.orderId,
        effectiveLatencyMs,
      );

      return {
        messageId,
        recipient: job.recipient.trim(),
        orderId: job.orderId.trim(),
        attemptsUsed: attempt,
        sentAt: new Date().toISOString(),
      };
    } catch (error) {
      lastError = error;

      if (attempt < NOTIFICATION_RETRY_CONFIG.maxAttempts) {
        const delayMs = computeBackoffDelayMs(attempt);
        await sleep(delayMs);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Transactional notification delivery failed");
}
