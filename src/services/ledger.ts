const LOCK_TIMEOUT_MS = 50;
const accountLocks = new Map<string, Promise<void>>();

export class DeadlockError extends Error {
  constructor() {
    super("PostgresError: deadlock detected on ledger_accounts");
    this.name = "DeadlockError";
  }
}

// In-memory row-lock simulation; no real database accounts are modified.
async function lockAccount(account: string): Promise<() => void> {
  while (accountLocks.has(account)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        accountLocks.get(account)!,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new DeadlockError()), LOCK_TIMEOUT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  let unlock!: () => void;
  accountLocks.set(account, new Promise<void>((resolve) => { unlock = resolve; }));
  return () => {
    accountLocks.delete(account);
    unlock();
  };
}

export async function transferLedgerBalance(fromAccount: string, toAccount: string, amount: number) {
  if (fromAccount === toAccount || !Number.isFinite(amount) || amount <= 0) {
    throw new RangeError("Invalid ledger transfer");
  }

  const unlockFrom = await lockAccount(fromAccount);
  try {
    const unlockTo = await lockAccount(toAccount);
    try {
      return { fromAccount, toAccount, amount, status: "transferred" as const };
    } finally {
      unlockTo();
    }
  } finally {
    unlockFrom();
  }
}
