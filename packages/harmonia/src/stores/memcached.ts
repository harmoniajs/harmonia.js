import { assertLifetime, type StateStore } from "../store.js";

/** A value and the token that `cas()` needs to replace it. */
export interface MemcachedCasEntry {
  /** The saved text. */
  readonly value: string;
  /** Changes every time the value does. */
  readonly cas: MemcachedCasToken;
}

/** A CAS token in whichever type the client uses. */
export type MemcachedCasToken = string | number | bigint;

/**
 * The Memcached methods the store calls. Most clients need a small wrapper. Failed requests must
 * reject.
 */
export interface MemcachedStoreClient {
  /** Reads a value and its CAS token. Resolves to `null` if the key is missing. */
  gets(key: string): PromiseLike<MemcachedCasEntry | null>;
  /** Saves a value. A lifetime of `0` never expires. */
  set(key: string, value: string, lifetimeSeconds: number): PromiseLike<void>;
  /**
   * Saves a value only if the key is missing, and resolves to whether it saved. The store only has
   * `compareAndSet()` if the client has this.
   */
  add?(key: string, value: string, lifetimeSeconds: number): PromiseLike<boolean>;
  /** Replaces a value only if its token still matches, and resolves to whether it saved. */
  cas(
    key: string,
    value: string,
    cas: MemcachedCasToken,
    lifetimeSeconds: number,
  ): PromiseLike<boolean>;
  /** Deletes a value. */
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

/**
 * Creates a store in Memcached, which can drop components before they expire.
 *
 * @param client - A client that you connect and close yourself.
 * @returns A store. It has `compareAndSet()` if the client has `add()`.
 */
export function createMemcachedStore(client: MemcachedStoreClient): StateStore {
  const add = client.add?.bind(client);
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
    compareAndSet:
      add &&
      (async (key, expected, next, lifetimeMs) => {
        const ttl = expiration(lifetimeMs);
        const entry = await client.gets(key);
        if (!entry) {
          if (expected !== null) return false;
          return next === null || add(key, valuePrefix + next, ttl);
        }
        if (decode(entry.value) !== expected) return false;
        if (next === null) return client.cas(key, consumedValue, entry.cas, 60);
        return client.cas(key, valuePrefix + next, entry.cas, ttl);
      }),
    async take(key) {
      while (true) {
        const entry = await client.gets(key);
        if (!entry) return null;
        const value = decode(entry.value);
        if (value === null) return null;

        const consumed = await client.cas(key, consumedValue, entry.cas, 60);
        if (!consumed) continue;
        // A later writer may already have replaced this tombstone.
        return value;
      }
    },
  };
}
