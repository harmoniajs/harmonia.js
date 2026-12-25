import { describe, expect, test } from "bun:test";
import * as http from "harmonia.js/http";
import { testBot as httpBot } from "harmonia.js/http/testing";
import { command, type Messages, type RefusalContext } from "harmonia.js";
import { testBot, type TestRequest } from "harmonia.js/testing";
import { createSignal } from "solid-js";
import { Button, Option, Row, Select, Text, view } from "../src/index.js";
import { counter } from "./fixtures.js";

const about = { name: "count", description: "Counts" };
const initial = { count: 0, visible: true };

function Colors() {
  const [color, setColor] = createSignal("nothing");
  return (
    <>
      <Text>Picked {color()}</Text>
      <Row>
        <Select placeholder="Color" onChange={({ values }) => setColor(values.join(" and "))}>
          <Option value="red">Red</Option>
          <Option value="blue">Blue</Option>
        </Select>
      </Row>
      <Row>
        <Button onClick={() => setColor("nothing")}>Reset</Button>
      </Row>
    </>
  );
}

describe("a test bot", () => {
  test("clicks through a live view", async () => {
    const bot = testBot({
      modules: [{ commands: [command({ ...about, run: () => view(() => <Colors />) })] }],
    });
    const reply = await bot.command("count");
    expect(reply.content).toBe("Picked nothing");

    await reply.select("Color", "blue");
    expect(reply.content).toBe("Picked blue");
    await reply.click("Reset");
    expect(reply.content).toBe("Picked nothing");
    await bot.stop();
  });

  test.each(["Gateway", "HTTP"])("refuses clicks in the app's words over %s", async (runtime) => {
    const definition = counter();
    const sam = { as: { username: "sam" } };
    async function refuse(messages?: Messages) {
      const run = () => definition(initial);
      const config = { messages, views: [definition] };
      const bot =
        runtime === "HTTP"
          ? httpBot({ ...(config as object), commands: [http.command({ ...about, run })] })
          : testBot({ messages, modules: [{ commands: [command({ ...about, run })], ...config }] });
      const reply = await bot.command("count");
      const refusal = await reply.click("Increment", sam);
      await bot.stop();
      return refusal;
    }

    expect(await refuse()).toMatchObject({
      content: "This interaction belongs to someone else.",
      ephemeral: true,
    });
    const notYours = ({ interaction }: RefusalContext) =>
      `Not your counter, ${interaction.locale}!`;
    expect(await refuse({ notYours })).toMatchObject({
      content: "Not your counter, en-US!",
      ephemeral: true,
    });
  });

  test.each(["Gateway", "HTTP"])(
    "can do anything in Discord from a click over %s",
    async (runtime) => {
      const run = () =>
        view(() => (
          <Row>
            <Button
              onClick={async ({ api, bot, userId }) => {
                await api.guilds.addRoleToMember("1", userId, "2");
                await bot.dm(userId, "Welcome to the club!");
              }}
            >
              Join
            </Button>
          </Row>
        ));
      const paths: string[] = [];
      const onRequest = ({ method, path }: TestRequest) => {
        if (method === "PUT") paths.push(path);
      };
      const bot =
        runtime === "HTTP"
          ? httpBot({ commands: [http.command({ ...about, run })], resident: true, onRequest })
          : testBot({ modules: [{ commands: [command({ ...about, run })] }], onRequest });
      const reply = await bot.command("count");
      await reply.click("Join");
      await bot.stop();
      expect(paths).toEqual([expect.stringMatching(/^\/guilds\/1\/members\/\d+\/roles\/2$/)]);
      expect(bot.messages).toMatchObject([{ content: "Welcome to the club!" }]);
    },
  );

  test("click handlers get `env` over HTTP", async () => {
    const votes: string[] = [];
    const run = () =>
      view(() => (
        <Button onClick={({ env, userId }) => Reflect.get(env, "vote")(userId)}>Vote</Button>
      ));
    const bot = httpBot({
      commands: [http.command({ ...about, run })],
      resident: true,
      env: { vote: (userId: string) => votes.push(userId) } as http.HttpEnv,
    });
    const reply = await bot.command("count", {}, { as: { id: "1234" } });
    await reply.click("Vote", { as: { id: "1234" } });
    await bot.stop();
    expect(votes).toEqual(["1234"]);
  });

  test("shows what the app changes in a durable view", async () => {
    const definition = counter();
    let id = "";
    const count = command({
      ...about,
      async run({ mount }) {
        const handle = await mount(definition(initial));
        ({ id } = handle);
        return handle;
      },
    });
    const bot = testBot({ modules: [{ commands: [count], views: [definition] }] });
    const reply = await bot.command("count");
    await reply.click("Increment");
    expect(reply.content).toBe("**Counter:** 1 / 2");

    const handle = await bot.app.views.get(definition, id);
    await handle?.setState((draft) => {
      draft.count = 5;
    });
    expect(reply.content).toBe("**Counter:** 5 / 10");
    await bot.stop();
  });

  test("shows what the app changes in a durable view over HTTP", async () => {
    const definition = counter();
    let id = "";
    const count = http.command({
      ...about,
      async run({ mount }) {
        const handle = await mount(definition(initial));
        ({ id } = handle);
        return handle;
      },
    });
    const bot = httpBot({ commands: [count], views: [definition] });
    const reply = await bot.command("count");
    await reply.click("Increment");
    expect(reply.content).toBe("**Counter:** 1 / 2");

    await bot.app.views.with({} as http.HttpEnv, definition, id, (handle) =>
      handle.setState((draft) => {
        draft.count = 5;
      }),
    );
    expect(reply.content).toBe("**Counter:** 5 / 10");
  });
});
