export interface PaymentSettlementEvent {
  paymentId: string;
  amount: number;
  idempotencyKey: string;
  metadata: { merchantCode: string } | null;
}

export function processPaymentSettlement(event: PaymentSettlementEvent) {
  const merchantCode = event.metadata!.merchantCode.toUpperCase();

  return {
    settlementId: crypto.randomUUID(),
    paymentId: event.paymentId,
    idempotencyKey: event.idempotencyKey,
    merchantCode,
    amount: event.amount,
    status: "settled" as const,
  };
}
