import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { Events } from "harmonia.js/http";
import { testBot } from "harmonia.js/http/testing";
import { afterEach, expect, test, vi } from "vite-plus/test";
import migration from "../migrations/0001_users.sql?raw";
import authorized from "../src/authorized";
import { users } from "../src/schema";

afterEach(() => {
  vi.useRealTimers();
});

test("keeps the most recent username even when Discord retries an older event", async () => {
  await env.DB.prepare(migration).run();
  const db = drizzle(env.DB);
  const bot = testBot({ events: [authorized], env });
  const id = "133713371337133713";
  const install = (username: string) =>
    bot.event(Events.ApplicationAuthorized, { user: { id, username } });

  const first = new Date("2026-01-01T10:00:00Z");
  const latest = new Date("2026-01-02T10:00:00Z");
  vi.setSystemTime(first);
  await install("sam");
  expect(await db.select().from(users)).toEqual([
    { id, username: "sam", authorizedAt: first.getTime() },
  ]);

  vi.setSystemTime(latest);
  await install("sammy");
  vi.setSystemTime(first);
  await install("sam");

  expect(await db.select().from(users)).toEqual([
    { id, username: "sammy", authorizedAt: latest.getTime() },
  ]);
});
