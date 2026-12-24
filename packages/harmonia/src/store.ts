/**
 * Where Harmonia saves components, views, cooldowns and tasks. Implement it to use your own
 * database, and test it with `verifyStateStore()` from `harmonia.js/stores/testing`.
 */
export interface StateStore {
  /**
   * Reads a value.
   *
   * @param key - The key to read.
   * @returns The value, or `null` if it's missing or expired.
   */
  get(key: string): Promise<string | null>;
  /**
   * Saves a value and replaces any earlier value and expiry.
   *
   * @param key - The key to write.
   * @param value - The value to save.
   * @param lifetimeMs - Milliseconds until it expires, or `null` to keep it.
   */
  set(key: string, value: string, lifetimeMs: number | null): Promise<void>;
  /**
   * Deletes a value.
   *
   * @param key - The key to delete.
   */
  delete(key: string): Promise<void>;
  /**
   * Reads and deletes a value in one atomic step, so only one caller gets it.
   *
   * @param key - The key to take.
   * @returns The value, or `null` if it's missing or expired.
   */
  take(key: string): Promise<string | null>;
  /**
   * Saves a value only if nobody changed it first, in one atomic step. Tasks need this on the
   * Gateway, and durable views over HTTP. Without it, two uses in the same instant can both get past
   * a cooldown.
   *
   * @param key - The key to write.
   * @param expected - The current value, or `null` if the key should be missing or expired.
   * @param next - The value to save, or `null` to delete the key.
   * @param lifetimeMs - Milliseconds until it expires, or `null` to keep it.
   * @returns Whether it saved.
   */
  compareAndSet?(
    key: string,
    expected: string | null,
    next: string | null,
    lifetimeMs: number | null,
  ): Promise<boolean>;
}

/** A {@link StateStore} that has `compareAndSet()`. */
export interface AtomicStateStore extends StateStore {
  /** Saves a value only if nobody changed it first. See {@link StateStore.compareAndSet}. */
  compareAndSet: NonNullable<StateStore["compareAndSet"]>;
}

export function assertLifetime(lifetimeMs: number | null): void {
  if (lifetimeMs !== null && (!Number.isSafeInteger(lifetimeMs) || lifetimeMs <= 0)) {
    throw new RangeError("lifetimeMs must be a positive safe integer or null");
  }
}
