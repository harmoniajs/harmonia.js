/** Saves components and views. Implement it to use your own database. */
export interface StateStore {
  /** Returns null when the key is absent or expired. */
  get(key: string): Promise<string | null>;
  /** Replaces the value and TTL. Lifetime must be a positive safe integer; null means no expiration. */
  set(key: string, value: string, lifetimeMs: number | null): Promise<void>;
  delete(key: string): Promise<void>;
  /** Atomically returns and deletes the current unexpired value, or null when absent. */
  take(key: string): Promise<string | null>;
  /**
   * Atomically replaces the value and TTL if the current value is `expected`, and returns whether
   * it did. A null `expected` means absent or expired. A null `next` deletes the key. Durable views
   * over HTTP need it.
   */
  compareAndSet?(
    key: string,
    expected: string | null,
    next: string | null,
    lifetimeMs: number | null,
  ): Promise<boolean>;
}

/** A {@link StateStore} with conditional writes. */
export interface AtomicStateStore extends StateStore {
  compareAndSet: NonNullable<StateStore["compareAndSet"]>;
}

export function assertLifetime(lifetimeMs: number | null): void {
  if (lifetimeMs !== null && (!Number.isSafeInteger(lifetimeMs) || lifetimeMs <= 0)) {
    throw new RangeError("lifetimeMs must be a positive safe integer or null");
  }
}
