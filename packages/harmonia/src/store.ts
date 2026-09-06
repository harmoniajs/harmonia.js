export interface StateStore {
  /** Returns null when the key is absent or expired. */
  get(key: string): Promise<string | null>;
  /** Replaces the value and TTL. Lifetime must be a positive safe integer; null means no expiration. */
  set(key: string, value: string, lifetimeMs: number | null): Promise<void>;
  delete(key: string): Promise<void>;
  /** Atomically returns and deletes the current unexpired value, or null when absent. */
  take(key: string): Promise<string | null>;
}

export function assertLifetime(lifetimeMs: number | null): void {
  if (lifetimeMs !== null && (!Number.isSafeInteger(lifetimeMs) || lifetimeMs <= 0)) {
    throw new RangeError("lifetimeMs must be a positive safe integer or null");
  }
}
