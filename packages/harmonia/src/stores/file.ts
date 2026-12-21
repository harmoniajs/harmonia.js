import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { hasProperty, isPrimitive } from "../internal/values.js";
import { assertLifetime, type AtomicStateStore } from "../store.js";

/** A store in a local SQLite file. Create one with {@link createFileStore}. */
export interface FileStore extends AtomicStateStore {
  /** Closes the database. Detach the app first. */
  close(): void;
}

/** Options for {@link createFileStore}. */
export interface FileStoreOptions {
  /** The database's path. Missing folders and tables are created. */
  file: string;
  /**
   * How long to wait for a locked database, in milliseconds. Waiting blocks the whole process.
   *
   * @defaultValue 0
   */
  busyTimeoutMs?: number;
}

interface FileStoreSettings {
  path: string;
  busyTimeoutMs: number;
}

const maximumBusyTimeoutMs = 0x7fff_ffff;

const getQuery = `
  SELECT "value"
  FROM "harmonia_state"
  WHERE "key" = ?
    AND (
      "expires_at" IS NULL
      OR "expires_at" > CAST(unixepoch('subsec') * 1000 AS INTEGER)
    )
`;

const setQuery = `
  INSERT INTO "harmonia_state" ("key", "value", "expires_at")
  VALUES (
    ?,
    ?,
    CASE
      WHEN ? IS NULL THEN NULL
      ELSE CAST(unixepoch('subsec') * 1000 AS INTEGER) + ?
    END
  )
  ON CONFLICT ("key") DO UPDATE SET
    "value" = excluded."value",
    "expires_at" = excluded."expires_at"
`;

const sweepQuery = `
  DELETE FROM "harmonia_state"
  WHERE "expires_at" IS NOT NULL
    AND "expires_at" <= CAST(unixepoch('subsec') * 1000 AS INTEGER)
`;

const removeQuery = 'DELETE FROM "harmonia_state" WHERE "key" = ?';

const takeQuery = `
  DELETE FROM "harmonia_state"
  WHERE "key" = ?
    AND (
      "expires_at" IS NULL
      OR "expires_at" > CAST(unixepoch('subsec') * 1000 AS INTEGER)
    )
  RETURNING "value"
`;

const schemaQuery = `
  CREATE TABLE IF NOT EXISTS "harmonia_state" (
    "key" TEXT PRIMARY KEY,
    "value" TEXT NOT NULL,
    "expires_at" INTEGER
  )
`;

const indexQuery = `
  CREATE INDEX IF NOT EXISTS "harmonia_state_expires_at_idx"
  ON "harmonia_state" ("expires_at")
`;

/**
 * Creates a store in a local SQLite file, so components keep working after a restart.
 *
 * @param options - The file and lock timeout.
 * @returns A store to close when the app shuts down.
 * @throws Error if the path is empty or `":memory:"`, or its disk doesn't support SQLite's WAL
 * mode.
 *
 * @example
 * ```ts
 * const state = createFileStore({ file: "./data/harmonia.sqlite" });
 * ```
 */
export function createFileStore(options: FileStoreOptions): FileStore {
  const { path, busyTimeoutMs } = fileStoreSettings(options);
  let closed = false;
  const database = new DatabaseSync(path, { timeout: busyTimeoutMs });

  try {
    const journalMode = database.prepare("PRAGMA journal_mode = WAL").get();
    const isWal = hasProperty(journalMode, "journal_mode", (value): value is string => {
      return isPrimitive(value, "string") && value.toLowerCase() === "wal";
    });
    if (!isWal) throw new Error("File store requires SQLite WAL support");

    database.exec(schemaQuery);
    database.exec(indexQuery);

    const get = database.prepare(getQuery);
    const set = database.prepare(setQuery);
    const sweep = database.prepare(sweepQuery);
    const remove = database.prepare(removeQuery);
    const take = database.prepare(takeQuery);

    return {
      async get(key) {
        const row = get.get(key);
        if (row === undefined) return null;
        if (!hasProperty(row, "value", (value): value is string => isPrimitive(value, "string"))) {
          throw new TypeError("File store returned an invalid state value");
        }
        return row.value;
      },
      async set(key, value, lifetimeMs) {
        assertLifetime(lifetimeMs);
        const lifetime = lifetimeMs === null ? null : BigInt(lifetimeMs);
        sweep.run();
        set.run(key, value, lifetime, lifetime);
      },
      async delete(key) {
        remove.run(key);
      },
      async compareAndSet(key, expected, next, lifetimeMs) {
        assertLifetime(lifetimeMs);
        database.exec("BEGIN IMMEDIATE");
        try {
          const matches = (get.get(key)?.value ?? null) === expected;
          if (matches) {
            const ttl = lifetimeMs === null ? null : BigInt(lifetimeMs);
            if (next === null) remove.run(key);
            else set.run(key, next, ttl, ttl);
          }
          database.exec("COMMIT");
          return matches;
        } catch (error) {
          database.exec("ROLLBACK");
          throw error;
        }
      },
      async take(key) {
        const row = take.get(key);
        if (row === undefined) return null;
        if (!hasProperty(row, "value", (value): value is string => isPrimitive(value, "string"))) {
          throw new TypeError("File store returned an invalid state value");
        }
        return row.value;
      },
      close() {
        if (closed) return;
        database.close();
        closed = true;
      },
    };
  } catch (error) {
    database.close();
    throw error;
  }
}

function fileStoreSettings(options: FileStoreOptions): FileStoreSettings {
  const path = options.file;
  if (path.length === 0 || path === ":memory:") {
    throw new Error("File store requires a persistent database path");
  }

  const busyTimeoutMs = options.busyTimeoutMs ?? 0;
  if (
    !Number.isSafeInteger(busyTimeoutMs) ||
    busyTimeoutMs < 0 ||
    busyTimeoutMs > maximumBusyTimeoutMs
  ) {
    throw new RangeError("busyTimeoutMs must be an integer between 0 and 2147483647");
  }

  mkdirSync(dirname(path), { recursive: true });
  return { path, busyTimeoutMs };
}
