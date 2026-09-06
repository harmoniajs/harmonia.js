import { assertLifetime, type StateStore } from "../store.js";

export interface RedisStoreClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<string | null>;
  set(key: string, value: string, expiration: "PX", lifetimeMs: number): Promise<string | null>;
  del(key: string): Promise<number>;
  getdel(key: string): Promise<string | null>;
}

export function createRedisStore(redis: RedisStoreClient): StateStore {
  return {
    get: (key) => redis.get(key),
    async set(key, value, lifetimeMs) {
      assertLifetime(lifetimeMs);
      if (lifetimeMs === null) {
        await redis.set(key, value);
        return;
      }

      await redis.set(key, value, "PX", lifetimeMs);
    },
    async delete(key) {
      await redis.del(key);
    },
    take: (key) => redis.getdel(key),
  };
}
