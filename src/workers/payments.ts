import { Pool } from "../db/pool";

// dpl_771: scale settlement worker concurrency 3x for flash sale volume
export const PAYMENT_WORKER_CONCURRENCY = 12;

export interface SettlementRecord {
  settlementId: string;
  status: "settled";
  connectionId: string;
  settledAt: string;
}

async function settleSinglePayment(settlementId: string): Promise<SettlementRecord> {
  const normalizedId = settlementId.trim();
  if (normalizedId.length === 0) {
    throw new Error("Invalid settlementId: value must not be empty");
  }

  const connection = await Pool.acquire(`payments-worker:settlement:${normalizedId}`);
  try {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 10);
    });

    return {
      settlementId: normalizedId,
      status: "settled",
      connectionId: connection.id,
      settledAt: new Date().toISOString(),
    };
  } finally {
    connection.release();
  }
}

export async function processSettlementBatch(
  batchIds: string[],
): Promise<SettlementRecord[]> {
  const results: SettlementRecord[] = [];

  for (let offset = 0; offset < batchIds.length; offset += PAYMENT_WORKER_CONCURRENCY) {
    const windowIds = batchIds.slice(offset, offset + PAYMENT_WORKER_CONCURRENCY);
    const settledChunk = await Promise.all(
      windowIds.map((settlementId) => settleSinglePayment(settlementId)),
    );
    results.push(...settledChunk);
  }

  return results;
}
