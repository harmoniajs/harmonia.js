import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

import { createFileStore } from "harmonia.js/stores/file";

const file = `.file-store-test-${process.pid}.sqlite`;
const setMarker = `${file}.set-ready`;
const takeMarker = `${file}.take-ready`;

async function holdWriteLock(marker, durationMs) {
  const script = `
    import { DatabaseSync } from "node:sqlite";
    import { writeFile } from "node:fs/promises";
    const database = new DatabaseSync(process.argv[1]);
    database.exec("BEGIN IMMEDIATE");
    await writeFile(process.argv[2], "ready");
    await new Promise(resolve => setTimeout(resolve, Number(process.argv[3])));
    await writeFile(process.argv[2], String(Date.now()));
    database.exec("COMMIT");
    database.close();
  `;
  const subprocess = spawn(process.execPath, [
    "--input-type=module",
    "-e",
    script,
    file,
    marker,
    String(durationMs),
  ]);

  for (let attempt = 0; attempt < 200; attempt++) {
    if (existsSync(marker)) return subprocess;
    if (subprocess.exitCode !== null) throw new Error("Lock process failed");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }

  subprocess.kill();
  throw new Error("Timed out waiting for SQLite write lock");
}

async function exitCode(subprocess) {
  return subprocess.exitCode ?? (await new Promise((resolve) => subprocess.on("exit", resolve)));
}

let store = createFileStore({ file, busyTimeoutMs: 2_000 });
try {
  assert.equal(await store.get("missing"), null);
  await store.set("persistent", "first", null);
  await store.set("persistent", "second", null);
  store.close();
  store = createFileStore({ file, busyTimeoutMs: 2_000 });
  assert.equal(await store.get("persistent"), "second");

  await assert.rejects(store.set("persistent", "invalid", 0), RangeError);
  assert.equal(await store.get("persistent"), "second");

  assert.deepEqual(await Promise.all([store.take("persistent"), store.take("persistent")]), [
    "second",
    null,
  ]);
  await store.set("deleted", "value", null);
  await store.delete("deleted");
  assert.equal(await store.get("deleted"), null);

  const setLock = await holdWriteLock(setMarker, 150);
  await store.set("delayed", "value", 25);
  const completedAt = Date.now();
  assert.equal(await exitCode(setLock), 0);
  const releasedAt = Number(await readFile(setMarker, "utf8"));
  const database = new DatabaseSync(file);
  try {
    const row = database
      .prepare('SELECT "expires_at" FROM "harmonia_state" WHERE "key" = ?')
      .get("delayed");
    assert.ok(row.expires_at >= releasedAt + 25);
    assert.ok(row.expires_at <= completedAt + 25);
  } finally {
    database.close();
  }

  const takeLifetimeMs = 1_000;
  await store.set("expiring", "value", takeLifetimeMs);
  const expiresAt = Date.now() + takeLifetimeMs;
  const takeLock = await holdWriteLock(takeMarker, 1_200);
  assert.ok(Date.now() < expiresAt);
  assert.equal(await store.take("expiring"), null);
  assert.equal(await exitCode(takeLock), 0);
} finally {
  store.close();
  store.close();
  await assert.rejects(store.get("missing"));
  await Promise.all(
    [file, `${file}-shm`, `${file}-wal`, setMarker, takeMarker].map((path) =>
      rm(path, { force: true }),
    ),
  );
}
