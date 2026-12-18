export interface PoolConfig {
  readonly poolLimit: number;
  readonly acquireTimeoutMs: number;
}

export interface PooledConnection {
  readonly id: string;
  readonly caller: string;
  readonly acquiredAt: number;
  release(): void;
}

export interface PoolStats {
  readonly activeConnections: number;
  readonly poolLimit: number;
  readonly waitingRequests: number;
  readonly activeCallers: readonly string[];
}

export class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeoutError";
  }
}

export const dbPoolConfig: PoolConfig = {
  poolLimit: 12,
  acquireTimeoutMs: 5000,
};

interface ActiveLease {
  readonly id: string;
  readonly caller: string;
  readonly acquiredAt: number;
}

const activeLeases = new Map<string, ActiveLease>();
let leaseSequence = 0;
let waitingRequests = 0;

export const Pool = {
  async acquire(caller: string): Promise<PooledConnection> {
    if (activeLeases.size >= dbPoolConfig.poolLimit) {
      waitingRequests += 1;
      try {
        throw new TimeoutError(
          `Pool.acquire() timed out after ${dbPoolConfig.acquireTimeoutMs}ms (active=${activeLeases.size}/${dbPoolConfig.poolLimit}, waiting=${waitingRequests})`,
        );
      } finally {
        waitingRequests -= 1;
      }
    }

    leaseSequence += 1;
    const id = `conn_${leaseSequence}`;
    const acquiredAt = Date.now();
    activeLeases.set(id, { id, caller, acquiredAt });

    let released = false;

    return {
      id,
      caller,
      acquiredAt,
      release(): void {
        if (!released) {
          released = true;
          activeLeases.delete(id);
        }
      },
    };
  },

  getStats(): PoolStats {
    return {
      activeConnections: activeLeases.size,
      poolLimit: dbPoolConfig.poolLimit,
      waitingRequests,
      activeCallers: Array.from(activeLeases.values(), (lease) => lease.caller),
    };
  },
};
