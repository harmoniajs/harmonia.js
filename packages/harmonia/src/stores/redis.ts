import { assertLifetime, type StateStore } from "../store.js";

export interface RedisStoreClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<string | null>;
  set(key: string, value: string, expiration: "PX", lifetimeMs: number): Promise<string | null>;
  del(key: string): Promise<number>;
  getdel(key: string): Promise<string | null>;
  /** Enables `compareAndSet`. Redis clients can't type a script's result. */
  // oxlint-disable-next-line anti-slop/no-unknown-returns
  eval?(script: string, keyCount: number, ...args: string[]): Promise<unknown>;
}

const compare = `
  local current = redis.call('GET', KEYS[1])
  if ARGV[1] == 'missing' then
    if current then return 0 end
  elseif current ~= ARGV[2] then return 0 end
  if ARGV[3] == 'delete' then redis.call('DEL', KEYS[1])
  elseif ARGV[5] == '' then redis.call('SET', KEYS[1], ARGV[4])
  else redis.call('SET', KEYS[1], ARGV[4], 'PX', ARGV[5]) end
  return 1
`;

export function createRedisStore(redis: RedisStoreClient): StateStore {
  const evaluate = redis.eval?.bind(redis);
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
    compareAndSet:
      evaluate &&
      (async (key, expected, next, lifetimeMs) => {
        assertLifetime(lifetimeMs);
        const result = await evaluate(
          compare,
          1,
          key,
          expected === null ? "missing" : "value",
          expected ?? "",
          next === null ? "delete" : "set",
          next ?? "",
          String(lifetimeMs ?? ""),
        );
        return result === 1;
      }),
  };
}
