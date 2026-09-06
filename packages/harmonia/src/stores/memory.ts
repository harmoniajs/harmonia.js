import { assertLifetime, type StateStore } from "../store.js";

interface Entry {
  value: string;
  expiresAt: number | null;
}

export function createMemoryStore(): StateStore {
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

  return {
    async get(key) {
      return read(key)?.value ?? null;
    },
    async set(key, value, lifetimeMs) {
      assertLifetime(lifetimeMs);
      const now = Date.now();
      if (now >= nextSweepAt) sweep(now);
      const entry: Entry = {
        value,
        expiresAt: lifetimeMs === null ? null : now + lifetimeMs,
      };
      entries.set(key, entry);
      if (entry.expiresAt !== null) nextSweepAt = Math.min(nextSweepAt, entry.expiresAt);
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
