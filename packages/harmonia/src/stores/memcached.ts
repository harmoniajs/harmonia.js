import { assertLifetime, type StateStore } from "../store.js";

export interface MemcachedCasEntry {
  readonly value: string;
  readonly cas: MemcachedCasToken;
}

export type MemcachedCasToken = string | number | bigint;

export interface MemcachedStoreClient {
  gets(key: string): PromiseLike<MemcachedCasEntry | null>;
  set(key: string, value: string, lifetimeSeconds: number): PromiseLike<void>;
  cas(
    key: string,
    value: string,
    cas: MemcachedCasToken,
    lifetimeSeconds: number,
  ): PromiseLike<boolean>;
  delete(key: string): PromiseLike<void>;
}

const valuePrefix = "harmonia:value:";
const consumedValue = "harmonia:consumed";
const maximumRelativeLifetimeSeconds = 60 * 60 * 24 * 30;
const maximumExpiration = 0xffff_ffff;

function expiration(lifetimeMs: number | null): number {
  assertLifetime(lifetimeMs);
  if (lifetimeMs === null) return 0;

  const lifetimeSeconds = Math.ceil(lifetimeMs / 1_000);
  if (lifetimeSeconds <= maximumRelativeLifetimeSeconds) return lifetimeSeconds;

  const expiresAt = Math.ceil(Date.now() / 1_000) + lifetimeSeconds;
  if (!Number.isSafeInteger(expiresAt) || expiresAt > maximumExpiration) {
    throw new RangeError("Memcached lifetime exceeds its maximum expiration timestamp");
  }
  return expiresAt;
}

function decode(value: string): string | null {
  if (value === consumedValue) return null;
  if (!value.startsWith(valuePrefix))
    throw new TypeError("Memcached returned an invalid state value");
  return value.slice(valuePrefix.length);
}

export function createMemcachedStore(client: MemcachedStoreClient): StateStore {
  return {
    async get(key) {
      const entry = await client.gets(key);
      return entry ? decode(entry.value) : null;
    },
    async set(key, value, lifetimeMs) {
      const lifetimeSeconds = expiration(lifetimeMs);
      await client.set(key, valuePrefix + value, lifetimeSeconds);
    },
    async delete(key) {
      await client.delete(key);
    },
    async take(key) {
      while (true) {
        const entry = await client.gets(key);
        if (!entry) return null;
        const value = decode(entry.value);
        if (value === null) return null;

        const consumed = await client.cas(key, consumedValue, entry.cas, 60);
        if (!consumed) continue;
        await client.delete(key);
        return value;
      }
    },
  };
}
