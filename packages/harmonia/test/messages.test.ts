import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import * as http from "../src/http.js";
import { testBot as httpBot } from "../src/http/testing.js";
import * as gateway from "../src/index.js";
import type { Messages } from "../src/index.js";
import { testBot } from "../src/testing.js";
import * as ui from "../src/ui.js";

// The HTTP versions take the same arguments, so one set of types is enough.
const runtimes = [
  { runtime: "Gateway", ...gateway, testBot },
  {
    runtime: "HTTP",
    ...(http as any as typeof gateway),
    testBot: httpBot as any as typeof testBot,
  },
];

afterEach(() => void setSystemTime());

describe.each(runtimes)("over $runtime", (library) => {
  const { allow, button, command, ephemeral, guard, testBot } = library;

  /** A bot with a `/refund` command, whose button works once and edits the message. */
  function refundBot(messages?: Messages, guards = [guard(() => allow())]) {
    const confirm = button({
      id: "confirm",
      consume: "once",
      update: true,
      guards,
      run: () => "Refunded.",
    });
    const refund = command({
      name: "refund",
      description: "Refund an order",
      async run({ make }) {
        const row = ui.row(await make(confirm, { label: "Confirm" }));
        return { content: "Are you sure?", components: [row] };
      },
    });
    return testBot({ messages, modules: [{ commands: [refund], components: [confirm] }] });
  }

  test("tells someone else that it's not theirs", async () => {
    const reply = await refundBot({ notYours: "Hey, that's not your button." }).command("refund");
    expect(await reply.click("Confirm", { as: { username: "sam" } })).toMatchObject({
      content: "Hey, that's not your button.",
      ephemeral: true,
    });
    expect(reply.content).toBe("Are you sure?");
  });

  test("tells someone that it's too old", async () => {
    let received: any;
    const bot = refundBot({
      async expired(context) {
        received = context;
        return { embeds: [{ description: "This button is too old, sorry." }] };
      },
    });
    const reply = await bot.command("refund");
    setSystemTime(Date.now() + 2 * 86_400_000);
    expect(await reply.click("Confirm")).toMatchObject({
      embeds: [{ description: "This button is too old, sorry." }],
      ephemeral: true,
    });
    expect(received.interaction.locale).toBe("en-US");
    expect(reply.content).toBe("Are you sure?");
  });

  test("tells whoever clicks too late, without changing the message", async () => {
    const both = Promise.withResolvers<void>();
    let clicks = 0;
    const together = guard(async () => {
      if (++clicks === 2) both.resolve();
      await both.promise;
      return allow();
    });
    const bot = refundBot({ expired: () => ephemeral("Too late!") }, [together]);
    const reply = await bot.command("refund");
    const answers = await Promise.all([reply.click("Confirm"), reply.click("Confirm")]);
    expect(answers.map(({ content }) => content).toSorted()).toEqual(["Refunded.", "Too late!"]);
    expect(answers.find(({ content }) => content === "Too late!")?.ephemeral).toBe(true);
    expect(reply.content).toBe("Refunded.");
  });
});
