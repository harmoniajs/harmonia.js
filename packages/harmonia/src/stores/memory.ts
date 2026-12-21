import { assertLifetime, type AtomicStateStore } from "../store.js";

interface Entry {
  value: string;
  expiresAt: number | null;
}

/**
 * Creates a store that keeps everything in memory. Restarting the process clears it.
 *
 * @returns A store for one process.
 *
 * @example
 * ```ts
 * const app = new Harmonia({ modules, state: createMemoryStore() });
 * ```
 */
export function createMemoryStore(): AtomicStateStore {
  const entries = new Map<string, Entry>();
  let nextSweepAt = Number.POSITIVE_INFINITY;

  function sweep(now: number): void {
    nextSweepAt = Number.POSITIVE_INFINITY;
    for (const [key, entry] of entries) {
      if (entry.expiresAt === null) continue;
      if (entry.expiresAt <= now) entries.delete(key);
      else nextSweepAt = Math.min(nextSweepAt, entry.expiresAt);
    }
  }

  function read(key: string): Entry | undefined {
    const entry = entries.get(key);
    if (
      entry?.expiresAt !== null &&
      entry?.expiresAt !== undefined &&
      entry.expiresAt <= Date.now()
    ) {
      entries.delete(key);
      return undefined;
    }

    return entry;
  }

  function write(key: string, value: string, lifetimeMs: number | null) {
    const now = Date.now();
    if (now >= nextSweepAt) sweep(now);
    const expiresAt = lifetimeMs === null ? null : now + lifetimeMs;
    entries.set(key, { value, expiresAt });
    if (expiresAt !== null) nextSweepAt = Math.min(nextSweepAt, expiresAt);
  }

  return {
    async get(key) {
      return read(key)?.value ?? null;
    },
    async set(key, value, lifetimeMs) {
      assertLifetime(lifetimeMs);
      write(key, value, lifetimeMs);
    },
    async compareAndSet(key, expected, next, lifetimeMs) {
      assertLifetime(lifetimeMs);
      if ((read(key)?.value ?? null) !== expected) return false;
      if (next === null) entries.delete(key);
      else write(key, next, lifetimeMs);
      return true;
    },
    async delete(key) {
      entries.delete(key);
    },
    async take(key) {
      const entry = read(key);
      if (!entry) return null;

      entries.delete(key);
      return entry.value;
    },
  };
}
