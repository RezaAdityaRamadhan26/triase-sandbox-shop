import { Pool } from "./db/pool";

export interface CheckoutPayload {
  orderId: string;
  amount: number;
  customerRef: string;
}

export interface CheckoutReceipt {
  orderId: string;
  customerRef: string;
  amount: number;
  status: "confirmed";
  connectionId: string;
  processedAt: string;
}

function validateCheckoutPayload(payload: CheckoutPayload): void {
  if (!payload.orderId || payload.orderId.trim().length === 0) {
    throw new Error("Invalid orderId: value must be a non-empty string");
  }

  if (!payload.customerRef || payload.customerRef.trim().length === 0) {
    throw new Error("Invalid customerRef: value must be a non-empty string");
  }

  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new RangeError("Invalid checkout amount: value must be a positive number");
  }
}

export async function handleCheckoutRequest(
  payload: CheckoutPayload,
): Promise<CheckoutReceipt> {
  validateCheckoutPayload(payload);

  const connection = await Pool.acquire("checkout-api:/api/checkout");
  try {
    await Promise.resolve();

    return {
      orderId: payload.orderId.trim(),
      customerRef: payload.customerRef.trim(),
      amount: Math.round(payload.amount * 100) / 100,
      status: "confirmed",
      connectionId: connection.id,
      processedAt: new Date().toISOString(),
    };
  } finally {
    connection.release();
  }
}
