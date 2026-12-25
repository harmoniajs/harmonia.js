import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApi } from "../packages/harmonia/src/internal/create-api.ts";
import type { Rest, RestOptions } from "../packages/harmonia/src/rest.ts";
import { createMemoryStore } from "../packages/harmonia/src/stores/memory.ts";
import { destination, generate } from "./discord-api.ts";

type Methods = Record<string, Record<string, (...args: unknown[]) => unknown>>;

const harmonia = join(import.meta.dir, "../packages/harmonia");
const { API }: { API: new (rest: Rest) => object } = await import(
  Bun.resolveSync("@discordjs/core/http-only", harmonia)
);

test("the generated file is up to date", () => {
  /** Without what the formatter changes. */
  const words = (code: string) => code.replaceAll(/[\s"'`,;|()]/g, "");
  expect(words(readFileSync(destination, "utf8"))).toBe(words(generate()));
});

/** Creates a client that records its requests, without what makes no difference. */
function recorder(create: (rest: Rest) => object) {
  const requests: Record<string, unknown>[] = [];
  const record =
    (verb: string) =>
    async (path: string, options: RestOptions = {}) => {
      const { auth = true, body, files = [], headers = {}, query = "", ...sent } = options;
      requests.push({
        ...sent,
        verb,
        path: decodeURIComponent(path),
        auth,
        body: body instanceof URLSearchParams ? String(body) : body,
        files,
        headers,
        query: String(query),
      });
    };
  const api = create({
    get: record("get"),
    post: record("post"),
    put: record("put"),
    patch: record("patch"),
    delete: record("delete"),
  }) as Methods;

  return async (group: string, method: string, args: readonly unknown[]) => {
    requests.length = 0;
    const result = await api[group]![method]!(...args);
    // One of them returns a link instead of sending anything.
    return requests[0] ?? { link: new URL(String(result)).search };
  };
}

const { signal } = new AbortController();
const file = { name: "cat.png", data: "meow" };
const everything = {
  name: "Order 12",
  limit: 5,
  none: undefined,
  nothing: null,
  when: new Date(0),
  tags: ["x", "y"],
  wait: true,
  thread_id: "7",
  with_member: false,
  with_counts: true,
  with_components: false,
  files: [file],
  file,
  targetUsersFile: file,
  message: { content: "Hi!", files: [file] },
};
const values = [
  "100000000000000001",
  "a b/c?d",
  "🎉",
  ["1", "2"],
  everything,
  { message: {} },
  { signal, reason: "Spam" },
  { signal, token: "secret", locale: "de" },
  undefined,
];

/** These still accept their settings instead of a query, but only `@discordjs/core` has to. */
const outdated = new Set(["guilds.get", "threads.getMember"]);

/** The same numbers every time, so that a failure doesn't come and go. */
function createRandom(seed = 7) {
  return (below: number) => (seed = (seed * 48271) % 2147483647) % below;
}

describe("every method does the same as in @discordjs/core", () => {
  const store = createMemoryStore();
  const create = (rest: Rest) => createApi(rest, { components: new Map(), store: () => store });
  const { rest: _rest, ...groups } = create({} as Rest);
  const methods = Object.entries(groups).flatMap(([group, methods]) =>
    Object.keys(methods).map((name) => [group, name] as const),
  );
  const [ours, original] = [recorder(create), recorder((rest) => new API(rest))];

  test.each(methods)("%s.%s()", async (group, name) => {
    const random = createRandom();
    const usable = outdated.has(`${group}.${name}`)
      ? values.filter((value) => value === everything || Object(value) !== value)
      : values;
    let compared = 0;
    for (let tries = 0; tries < 300; tries++) {
      const args = Array.from({ length: random(7) }, () => usable[random(usable.length)]);
      const expected = await original(group, name, args).catch(() => undefined);
      const sent = await ours(group, name, args).catch((error: Error) => error);
      // Neither of them can do anything with these.
      if (!expected || (sent instanceof Error && sent.message.endsWith("isn't an ID"))) continue;
      // Not every method has these settings. Then its type doesn't, either.
      for (const setting of ["reason", "signal"])
        if (!(setting in expected)) Reflect.deleteProperty(sent, setting);
      expect(sent).toEqual(expected);
      compared++;
    }
    expect(compared).toBeGreaterThan(20);
  });
});
