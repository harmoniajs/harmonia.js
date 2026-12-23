import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";

const guide = join(import.meta.dir, "../../../apps/docs/content/docs/stores/durable-objects.mdx");
const testing = join(import.meta.dir, "../src/stores/testing.ts");

const worker = `
  import { verifyStateStore } from ${JSON.stringify(testing)};
  import { State as Documented, state } from "./state";

  // Alarms can run late, and an expired value must still read as null. An alarm on time would hide
  // that, so only "expired" gets one.
  export class State extends Documented {
    async alarm() {
      if (this.ctx.id.name === "expired") await super.alarm();
    }
  }

  export default {
    async fetch() {
      await state.set("kept", "value", null);
      // The check below takes over a second, so this alarm has run by the time it's done.
      await state.set("expired", "value", 5);
      await state.set("deleted", "value", null);
      await state.delete("deleted");
      await state.set("taken", "value", null);
      await state.take("taken");
      await state.set("cleared", "value", null);
      await state.compareAndSet("cleared", "value", null, null);
      return new Response(await verifyStateStore(state).then(() => "passed", String));
    },
  };
`;

/** Builds a Worker around the guide's `src/state.ts`, so the guide is the only copy of it. */
async function bundle() {
  const markdown = await Bun.file(guide).text();
  const [, state = ""] = /```ts title="src\/state\.ts"\n([\s\S]*?)\n```/.exec(markdown) ?? [];
  const directory = await mkdtemp(join(tmpdir(), "harmonia-durable-objects-"));
  try {
    await Bun.write(join(directory, "state.ts"), state);
    await Bun.write(join(directory, "worker.ts"), worker);
    const { outputs } = await Bun.build({
      entrypoints: [join(directory, "worker.ts")],
      external: ["cloudflare:workers"],
    });
    return await outputs[0]!.text();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("the Durable Objects guide's store works in workerd", async () => {
  const miniflare = new Miniflare({
    enableDevRegistry: false,
    unsafeInspectDurableObjects: true,
    workers: [
      {
        config: {
          name: "state",
          compatibilityDate: "2026-12-01",
          exports: { State: { type: "durable-object", storage: "sqlite" } },
          manifest: {
            mainModule: "worker.js",
            modules: { "worker.js": { type: "esm", contents: await bundle() } },
          },
        },
      },
    ],
  });
  try {
    // Bun's undici ignores the dispatcher that `dispatchFetch` needs.
    const response = await fetch(await miniflare.ready);
    expect(await response.text()).toBe("passed");

    const stored: string[] = [];
    for (const name of ["kept", "expired", "deleted", "taken", "cleared"]) {
      const storage = await miniflare.unsafeGetDurableObjectStorage("state", "State", { name });
      // Where Durable Objects keep `storage.kv`. Deleting every key leaves the table behind.
      const tables = await storage.exec("SELECT name FROM sqlite_master WHERE name = '_cf_KV'");
      if (tables.length) stored.push(name);
    }
    // "kept" proves that the query can see a table at all.
    expect(stored).toEqual(["kept"]);
  } finally {
    await miniflare.dispose();
  }
});
