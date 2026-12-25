import { describe, expect, test } from "bun:test";
import * as http from "harmonia.js/http";
import { testBot as httpBot } from "harmonia.js/http/testing";
import { command, option, task, type Bot } from "harmonia.js";
import { testBot } from "harmonia.js/testing";
import { createSignal } from "solid-js";
import { z } from "zod";
import { Button, Row, Text, durable, view } from "../src/index.js";

const about = { name: "start", description: "Start a poll" };

/** A poll that knows who voted. */
const createPoll = () =>
  durable({
    id: "poll",
    state: z.object({ voters: z.array(z.string()) }),
    render: (state, setState) => (
      <>
        <Text>Votes: {state.voters.length}</Text>
        <Row>
          <Button
            id="vote"
            onClick={({ userId }) =>
              setState((draft) => {
                draft.voters.push(userId);
              })
            }
          >
            Vote
          </Button>
        </Row>
      </>
    ),
  });

type Poll = ReturnType<typeof createPoll>;

/** A bot with a task that uses `run`. The runtimes do the same. */
const runtimes = [
  {
    runtime: "Gateway",
    createBot(poll: Poll, run: (bot: Bot) => Promise<unknown>) {
      const post = task({ id: "post", run: ({ bot }) => run(bot) });
      const start = command({ ...about, run: () => post.schedule({ in: "1h" }) });
      const bot = testBot({ modules: [{ commands: [start], tasks: [post], views: [poll] }] });
      return { bot, outside: () => bot.app.bot };
    },
  },
  {
    runtime: "HTTP",
    createBot(poll: Poll, run: (bot: Bot) => Promise<unknown>) {
      const post = http.task({ id: "post", run: ({ bot }) => run(bot as Bot) });
      const start = http.command({
        ...about,
        run: ({ schedule }) => schedule(post, { in: "1h" }),
      });
      const bot = httpBot({ commands: [start], tasks: [post], views: [poll] });
      return { bot, outside: () => bot.app.bot() as Bot };
    },
  },
];

describe.each(runtimes)("bot.mount() over $runtime", ({ createBot }) => {
  test("sends a view from a task, and everyone can use it", async () => {
    const poll = createPoll();
    const { bot } = createBot(poll, async (bot) => {
      const view = await bot.mount("7", poll({ voters: [] }));
      await view.setState((draft) => {
        draft.voters.push("bot");
      });
    });
    await bot.command("start");
    await bot.runTasks();
    const [message] = bot.messages;
    expect(message!.content).toBe("Votes: 1");
    for (const username of ["sam", "alex"]) await message!.click("Vote", { as: { username } });
    expect(message!.content).toBe("Votes: 3");
    await bot.stop();
  });

  test("sends a view for one person", async () => {
    const poll = createPoll();
    const { bot } = createBot(poll, (bot) =>
      bot.mount("7", poll({ voters: [] }, { ownerId: "1234" })),
    );
    await bot.command("start");
    await bot.runTasks();
    const [message] = bot.messages;
    const refused = await message!.click("Vote", { as: { username: "alex" } });
    expect(refused).toMatchObject({
      content: "This interaction belongs to someone else.",
      ephemeral: true,
    });
    await message!.click("Vote", { as: { username: "sam", id: "1234" } });
    expect(message!.content).toBe("Votes: 1");
    await bot.stop();
  });

  test("sends a view as a DM, if the user accepts those", async () => {
    const poll = createPoll();
    const sent: unknown[] = [];
    const { bot } = createBot(poll, async (bot) => {
      for (const id of ["1234", "5678"]) sent.push(await bot.dm(id, poll({ voters: [] })));
    });
    await bot.command("start", {}, { as: { username: "alex", id: "5678", dms: false } });
    await bot.runTasks();
    expect(sent).toEqual([expect.objectContaining({ id: expect.any(String) }), undefined]);
    expect(bot.messages).toHaveLength(1);
    await bot.messages[0]!.click("Vote", { as: { username: "sam", id: "1234" } });
    expect(bot.messages[0]!.content).toBe("Votes: 1");
    await bot.stop();
  });

  test("sends a view from other code", async () => {
    const poll = createPoll();
    const { bot, outside } = createBot(poll, async () => {});
    await bot.command("start");
    const { id } = await outside().mount("7", poll({ voters: [] }));
    expect(id).toEqual(expect.any(String));
    const [message] = bot.messages;
    await message!.click("Vote");
    expect(message!.content).toBe("Votes: 1");
    await bot.stop();
  });

  test("needs a channel's ID", async () => {
    const poll = createPoll();
    const { bot, outside } = createBot(poll, async () => {});
    await bot.command("start");
    const mounting = outside().mount("general", poll({ voters: [] }));
    await expect(mounting).rejects.toThrow(`"general" isn't a channel ID`);
    await bot.stop();
  });
});

test("a command can reply with a view for someone else", async () => {
  function Challenge() {
    const [accepted, setAccepted] = createSignal(false);
    return (
      <>
        <Text>{accepted() ? "Let's go!" : "Are you in?"}</Text>
        <Row>
          <Button onClick={() => setAccepted(true)}>Accept</Button>
        </Row>
      </>
    );
  }
  const challenge = command({
    ...about,
    options: { opponent: option.user("Who?") },
    run: ({ options }) => view(() => <Challenge />, { ownerId: options.opponent.id }),
  });
  const bot = testBot({ modules: [{ commands: [challenge] }] });
  const opponent = { username: "alex", id: "1234" };
  const reply = await bot.command("start", { opponent });
  const refused = await reply.click("Accept");
  expect(refused.content).toBe("This interaction belongs to someone else.");
  await reply.click("Accept", { as: opponent });
  expect(reply.content).toBe("Let's go!");
  await bot.stop();
});

test("a live view that the bot sent updates by itself", async () => {
  const [seconds, setSeconds] = createSignal(3);
  const launch = command({
    ...about,
    async run({ bot }) {
      const countdown = await bot.mount(
        "7",
        view(() => <Text>{seconds()}...</Text>),
      );
      setSeconds(2);
      await Bun.sleep(1);
      await countdown.end(() => <Text>Liftoff!</Text>);
      return "Done.";
    },
  });
  const bot = testBot({ modules: [{ commands: [launch] }] });
  await bot.command("start");
  expect(bot.messages).toMatchObject([{ content: "Liftoff!" }]);
  await bot.stop();
});

test("TypeScript knows that `bot.mount()` isn't a reply", () => {
  const hello = () => view(() => <Text>Hello!</Text>);
  // @ts-expect-error the command still has to reply
  command({ ...about, run: ({ bot }) => bot.mount("7", hello()) });
  command({
    ...about,
    async run({ bot }) {
      // @ts-expect-error a view is for one person or for everyone
      view(() => <Text>Hello!</Text>, { ownerId: "1234", shared: true });
      // @ts-expect-error `bot.mount()` sends views
      await bot.send("7", hello());
      return "Done.";
    },
  });
});
