import { describe, expect, test } from "bun:test";
import {
  NOTIFICATION_RETRY_CONFIG,
  processNotificationJob,
} from "../src/services/notification";

describe("notification retry regression", () => {
  test("uses bounded exponential backoff", () => {
    expect(NOTIFICATION_RETRY_CONFIG).toEqual({
      maxAttempts: 3,
      baseDelayMs: 500,
      useExponentialBackoff: true,
    });
  });

  test("delivers a valid notification on the first attempt", async () => {
    const result = await processNotificationJob({
      recipient: " user@example.test ",
      orderId: " order-1 ",
      simulatedRelayLatencyMs: 120,
    });

    expect(result.attemptsUsed).toBe(1);
    expect(result.recipient).toBe("user@example.test");
    expect(result.orderId).toBe("order-1");
    expect(result.messageId).toStartWith("msg_order-1_");
  });

  test("waits between retries and returns the relay timeout", async () => {
    const started = performance.now();
    await expect(processNotificationJob({
      recipient: "user@example.test",
      orderId: "order-2",
      simulatedRelayLatencyMs: 5000,
    })).rejects.toThrow("SMTP relay handshake timed out after 5000ms");
    expect(performance.now() - started).toBeGreaterThanOrEqual(1400);
  }, 5000);
});
