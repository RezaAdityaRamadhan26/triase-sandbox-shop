import { calculateOrderTotal } from "./services/pricing";
import { Pool } from "./db/pool";

export const coupons = new Map([["HEMAT60", 60_000], ["HEMAT50", 50_000]]);

export class CheckoutPricingError extends Error {
  constructor(cause: Error) {
    super(cause.message, { cause });
    this.stack = cause.stack;
  }
}

export interface CheckoutPayload {
  couponCodes?: string[];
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

  const codes = payload.couponCodes ?? [];
  if (new Set(codes).size !== codes.length) throw new TypeError("Duplicate coupon code");
  const discounts = codes.map((code) => {
    const discount = coupons.get(code);
    if (discount === undefined) throw new TypeError("Unknown coupon code");
    return discount;
  });
  let total: number;
  try {
    total = calculateOrderTotal(payload.amount, discounts);
  } catch (error) {
    if (error instanceof RangeError) throw new CheckoutPricingError(error);
    throw error;
  }
  const connection = await Pool.acquire("checkout-api:/api/checkout");
  try {
    await Promise.resolve();

    return {
      orderId: payload.orderId.trim(),
      customerRef: payload.customerRef.trim(),
      amount: Math.round(total * 100) / 100,
      status: "confirmed",
      connectionId: connection.id,
      processedAt: new Date().toISOString(),
    };
  } finally {
    connection.release();
  }
}
