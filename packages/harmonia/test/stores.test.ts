import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { createFileStore } from "../src/stores/file.js";
import {
  createMemcachedStore,
  type MemcachedCasEntry,
  type MemcachedStoreClient,
} from "../src/stores/memcached.js";
import { createMemoryStore } from "../src/stores/memory.js";
import { verifyStateStore } from "../src/stores/testing.js";
import { createRedisStore, type RedisStoreClient } from "../src/stores/redis.js";

class RedisFixture implements RedisStoreClient {
  constructor(readonly calls: string[]) {}

  async get(key: string): Promise<string | null> {
    this.calls.push(`get:${key}`);
    return "stored";
  }

  async set(key: string, value: string): Promise<string | null>;
  async set(
    key: string,
    value: string,
    expiration: "PX",
    lifetimeMs: number,
  ): Promise<string | null>;
  async set(
    key: string,
    value: string,
    expiration?: "PX",
    lifetimeMs?: number,
  ): Promise<string | null> {
    const expiry = expiration ? `:${expiration}:${lifetimeMs}` : "";
    this.calls.push(`set:${key}:${value}${expiry}`);
    return "OK";
  }

  async del(key: string): Promise<number> {
    this.calls.push(`del:${key}`);
    return 1;
  }

  async getdel(key: string): Promise<string | null> {
    this.calls.push(`getdel:${key}`);
    return "taken";
  }
}

async function holdWriteLock(
  file: string,
  marker: string,
  durationMs: number,
): Promise<ReturnType<typeof Bun.spawn>> {
  const script = `
    import { DatabaseSync } from "node:sqlite";
    const database = new DatabaseSync(process.argv[1]);
    database.exec("BEGIN IMMEDIATE");
    await Bun.write(process.argv[2], "ready");
    await Bun.sleep(Number(process.argv[3]));
    await Bun.write(process.argv[2], String(Date.now()));
    database.exec("COMMIT");
    database.close();
  `;
  const subprocess = Bun.spawn([process.execPath, "-e", script, file, marker, String(durationMs)], {
    stderr: "pipe",
  });

  for (let attempt = 0; attempt < 200; attempt++) {
    if (await Bun.file(marker).exists()) return subprocess;
    if (subprocess.exitCode !== null) {
      throw new Error(`Lock process failed: ${await subprocess.stderr.text()}`);
    }
    await Bun.sleep(5);
  }

  subprocess.kill();
  throw new Error("Timed out waiting for SQLite write lock");
}

test("the public store contract works across SQLite clients and in memory", async () => {
  const dir = await mkdtemp(join(tmpdir(), "harmonia-store-"));
  const file = join(dir, "store.sqlite");
  const first = createFileStore({ file });
  const second = createFileStore({ file });
  try {
    await Promise.all([verifyStateStore(createMemoryStore()), verifyStateStore(first, second)]);
  } finally {
    first.close();
    second.close();
    await rm(dir, { recursive: true, force: true });
  }
});

describe("memory state store", () => {
  test("supports persistence, expiry, deletion, and atomic take", async () => {
    const store = createMemoryStore();

    await store.set("persistent", "one", null);
    expect(await store.get("persistent")).toBe("one");

    await store.set("unchanged", "two", null);
    await expect(store.set("unchanged", "replacement", 0)).rejects.toThrow(RangeError);
    expect(await store.get("unchanged")).toBe("two");

    await store.set("expiring", "soon", 5);
    await Bun.sleep(10);
    expect(await store.get("expiring")).toBeNull();

    await store.set("replacement", "old", 5);
    await store.set("replacement", "persistent", null);
    await Bun.sleep(10);
    expect(await store.get("replacement")).toBe("persistent");

    await store.set("expired-take", "gone", 5);
    await Bun.sleep(10);
    expect(await store.take("expired-take")).toBeNull();

    await store.set("take", "three", null);
    expect(await Promise.all([store.take("take"), store.take("take")])).toEqual(["three", null]);

    await store.delete("persistent");
    expect(await store.get("persistent")).toBeNull();

    for (const lifetime of [
      -1,
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      await expect(store.set("invalid", "value", lifetime)).rejects.toThrow(RangeError);
    }
  });
});

describe("Redis state store", () => {
  test("uses PX expiry and native atomic GETDEL", async () => {
    const calls: string[] = [];
    const redis = new RedisFixture(calls);
    const store = createRedisStore(redis);

    expect(await store.get("a")).toBe("stored");
    await store.set("a", "one", null);
    await store.set("b", "two", 2500);
    await expect(store.set("bad", "value", 0)).rejects.toThrow(RangeError);
    await store.delete("a");
    expect(await store.take("b")).toBe("taken");

    expect(calls).toEqual(["get:a", "set:a:one", "set:b:two:PX:2500", "del:a", "getdel:b"]);
  });
});

describe("file state store", () => {
  test("owns a persistent database with expiry and atomic take", async () => {
    const directory = await mkdtemp(join(tmpdir(), "harmonia-store-"));
    const path = join(directory, "nested", "state.sqlite");

    try {
      const first = createFileStore({ file: path });
      await first.set("persistent", "one", null);
      first.close();

      const store = createFileStore({ file: path });
      try {
        expect(await store.get("persistent")).toBe("one");

        await store.set("replacement", "old", 5);
        await store.set("replacement", "persistent", null);
        await Bun.sleep(10);
        expect(await store.get("replacement")).toBe("persistent");

        await store.set("expired", "gone", 5);
        await Bun.sleep(10);
        expect(await store.get("expired")).toBeNull();
        expect(await store.take("expired")).toBeNull();
        await store.set("sweep", "trigger", null);

        await store.set("take", "two", null);
        expect(await Promise.all([store.take("take"), store.take("take")])).toEqual(["two", null]);

        await expect(store.set("persistent", "bad", 0)).rejects.toThrow(RangeError);
        expect(await store.get("persistent")).toBe("one");
        await store.delete("persistent");
        expect(await store.get("persistent")).toBeNull();
      } finally {
        store.close();
        store.close();
      }

      using database = new DatabaseSync(path);
      const expired = database
        .prepare('SELECT 1 FROM "harmonia_state" WHERE "key" = ?')
        .all("expired");
      expect(expired).toHaveLength(0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("uses SQLite execution time after lock waits", async () => {
    const directory = await mkdtemp(join(tmpdir(), "harmonia-lock-"));
    const path = join(directory, "state.sqlite");
    const store = createFileStore({ file: path, busyTimeoutMs: 2_000 });

    try {
      const setLock = await holdWriteLock(path, join(directory, "set-ready"), 150);
      await store.set("delayed", "value", 25);
      const completedAt = Date.now();
      expect(await setLock.exited).toBe(0);
      const releasedAt = Number(await Bun.file(join(directory, "set-ready")).text());
      using database = new DatabaseSync(path);
      const row = database
        .prepare('SELECT "expires_at" FROM "harmonia_state" WHERE "key" = ?')
        .get("delayed");
      // Inspect the saved deadline: the value can expire while the child process exits.
      expect(row?.expires_at).toBeGreaterThanOrEqual(releasedAt + 25);
      expect(row?.expires_at).toBeLessThanOrEqual(completedAt + 25);

      const takeLifetimeMs = 1_000;
      await store.set("expiring", "value", takeLifetimeMs);
      const expiresAt = Date.now() + takeLifetimeMs;
      const takeLock = await holdWriteLock(path, join(directory, "take-ready"), 1_200);
      expect(Date.now()).toBeLessThan(expiresAt);
      expect(await store.take("expiring")).toBeNull();
      expect(await takeLock.exited).toBe(0);
    } finally {
      store.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("rejects temporary paths, invalid timeouts, and incompatible schemas", async () => {
    expect(() => createFileStore({ file: "" })).toThrow("persistent database path");
    expect(() => createFileStore({ file: ":memory:" })).toThrow("persistent database path");
    expect(() => createFileStore({ file: "state.sqlite", busyTimeoutMs: -1 })).toThrow(RangeError);
    expect(() => createFileStore({ file: "state.sqlite", busyTimeoutMs: 0.5 })).toThrow(RangeError);
    expect(() => createFileStore({ file: "state.sqlite", busyTimeoutMs: 0x8000_0000 })).toThrow(
      RangeError,
    );

    const directory = await mkdtemp(join(tmpdir(), "harmonia-schema-"));
    const path = join(directory, "state.sqlite");
    try {
      using database = new DatabaseSync(path);
      database.exec(`
        CREATE TABLE "harmonia_state" (
          "key" TEXT,
          "value" TEXT NOT NULL,
          "expires_at" INTEGER
        )
      `);
      expect(() => createFileStore({ file: path })).toThrow();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("rejects non-string values from a modified database", async () => {
    const directory = await mkdtemp(join(tmpdir(), "harmonia-value-"));
    const path = join(directory, "state.sqlite");
    const initial = createFileStore({ file: path });
    initial.close();

    try {
      using database = new DatabaseSync(path);
      database.exec(`
        INSERT INTO "harmonia_state" ("key", "value", "expires_at")
        VALUES ('invalid', X'01', NULL)
      `);

      const store = createFileStore({ file: path });
      try {
        await expect(store.get("invalid")).rejects.toThrow(TypeError);
        await expect(store.take("invalid")).rejects.toThrow(TypeError);
      } finally {
        store.close();
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("Memcached state store", () => {
  test("converts TTLs and atomically consumes with CAS", async () => {
    const entries = new Map<string, MemcachedCasEntry>();
    const lifetimes: number[] = [];
    let nextCas = 1;
    const memcached: MemcachedStoreClient = {
      async gets(key) {
        return entries.get(key) ?? null;
      },
      async set(key, value, lifetimeSeconds) {
        lifetimes.push(lifetimeSeconds);
        entries.set(key, { value, cas: nextCas++ });
      },
      async cas(key, value, cas, lifetimeSeconds) {
        const entry = entries.get(key);
        if (entry?.cas !== cas) return false;
        lifetimes.push(lifetimeSeconds);
        entries.set(key, { value, cas: nextCas++ });
        return true;
      },
      async delete(key) {
        entries.delete(key);
      },
    };
    const store = createMemcachedStore(memcached);

    await store.set("persistent", "one", null);
    await store.set("expiring", "two", 1);
    expect(await store.get("persistent")).toBe("one");
    expect(await store.get("expiring")).toBe("two");
    expect(lifetimes.slice(0, 2)).toEqual([0, 1]);

    await store.set("take", "three", null);
    expect(await Promise.all([store.take("take"), store.take("take")])).toEqual(["three", null]);
    expect(lifetimes.at(-1)).toBe(60);

    await expect(store.set("persistent", "bad", 0)).rejects.toThrow(RangeError);
    expect(await store.get("persistent")).toBe("one");
    await store.delete("persistent");
    expect(await store.get("persistent")).toBeNull();
  });
});
