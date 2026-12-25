import { describe, expect, expectTypeOf, test } from "bun:test";
import * as http from "harmonia.js/http";
import { testBot as httpBot } from "harmonia.js/http/testing";
import { command, field } from "harmonia.js";
import { testBot } from "harmonia.js/testing";
import { createSignal, Show } from "solid-js";
import { z } from "zod";
import { Button, Text, durable, view, type DurableView } from "../src/index.js";
import { discord } from "./discord.js";

const schema = z.object({ notes: z.array(z.string()), pinned: z.boolean(), locked: z.boolean() });

type Notes = z.infer<typeof schema>;

const empty: Notes = { notes: [], pinned: false, locked: false };

/** Notes that people add with a modal. `pinned` gives the button an ID. */
const notebook = (idle?: number) =>
  durable({
    id: "notes",
    idle,
    state: schema,
    render: (state, setState) => (
      <>
        <Text>{state.notes.join(", ") || "No notes yet"}</Text>
        <Button
          id={state.pinned ? "add" : undefined}
          disabled={state.locked}
          modal={{
            title: "Add a note",
            content: `Note ${state.notes.length + 1}`,
            fields: { text: field.paragraph("Note", { value: state.notes.at(-1) }) },
            onSubmit: ({ fields }) =>
              setState((draft) => {
                if (fields.text === "broken") throw new Error("Can't write that down");
                draft.notes.push(fields.text);
              }),
          }}
        >
          Add a note
        </Button>
        <Button
          onClick={() =>
            setState((draft) => {
              draft.notes = [];
            })
          }
        >
          Clear
        </Button>
      </>
    ),
  });

const about = { name: "notes", description: "Take notes" };

describe.each([
  {
    runtime: "Discord.js",
    createBot: (definition: DurableView<Notes>, notes: Notes) =>
      testBot({
        modules: [
          {
            commands: [command({ ...about, run: () => definition(notes, { shared: true }) })],
            views: [definition],
          },
        ],
      }),
  },
  {
    runtime: "HTTP",
    createBot: (definition: DurableView<Notes>, notes: Notes) =>
      httpBot({
        commands: [http.command({ ...about, run: () => definition(notes, { shared: true }) })],
        views: [definition],
      }),
  },
])("a modal over $runtime", ({ createBot }) => {
  test("updates the message when it's submitted", async () => {
    const bot = createBot(notebook(), empty);
    const reply = await bot.command("notes");
    const form = await reply.click("Add a note");
    expect(form.modal).toMatchObject({ title: "Add a note" });
    expect(JSON.stringify(form.modal)).toContain("Note 1");
    expect(reply.content).toBe("No notes yet");

    await form.submit({ text: "Buy milk" });
    expect(reply.content).toBe("Buy milk");
    expect(reply.followUps).toEqual([]);
    // It starts with the last note.
    await (await reply.click("Add a note")).submit();
    expect(reply.content).toBe("Buy milk, Buy milk");
    await bot.stop();
  });

  test("counts if the message changed while someone was typing and the button has an ID", async () => {
    for (const pinned of [true, false]) {
      const bot = createBot(notebook(), { ...empty, pinned });
      const reply = await bot.command("notes");
      const forms = [
        await reply.click("Add a note"),
        await reply.click("Add a note", { as: { username: "anna" } }),
      ] as const;
      await forms[0].submit({ text: "first" });
      const late = await forms[1].submit({ text: "second" });
      expect(reply.content).toBe(pinned ? "first, second" : "first");
      expect(late.ephemeral).toBe(!pinned);
      await bot.stop();
    }
  });
});

test("reads other kinds of fields in a live view", async () => {
  function Party() {
    const [guest, setGuest] = createSignal<{ username: string }>();
    return (
      <>
        <Show when={guest()} fallback="Nobody is coming">
          {(user) => <>{user().username} is coming</>}
        </Show>
        <Button
          modal={{
            title: "Invite someone",
            fields: { guest: field.user("Who?"), note: field.text("Note").optional() },
            onSubmit: ({ fields, interaction }) => {
              expect(fields.note).toBeUndefined();
              expect(interaction.type).toBe(5);
              setGuest(fields.guest);
            },
          }}
        >
          Invite
        </Button>
      </>
    );
  }
  const party = command({ ...about, run: () => view(() => <Party />) });
  const bot = testBot({ modules: [{ commands: [party] }] });
  const reply = await bot.command("notes");
  await (await reply.click("Invite")).submit({ guest: { username: "sam" } });
  expect(reply.content).toBe("sam is coming");
  await bot.stop();
});

test("types what people enter", () => {
  const fields = {
    count: field.color("Color"),
    size: field.select("Size", { options: ["S", "M"] }),
  };
  const typed = () => (
    <>
      <Button
        modal={{
          title: "Order",
          fields,
          onSubmit({ fields, userId }) {
            expectTypeOf(fields).toEqualTypeOf<{ count: number; size: "S" | "M" }>();
            expectTypeOf(userId).toEqualTypeOf<string>();
            // @ts-expect-error There's no such field.
            void fields.amount;
          },
        }}
      />
      {/* @ts-expect-error A button does one thing. */}
      <Button modal={{ title: "Order", fields, onSubmit() {} }} onClick={() => {}} />
      {/* @ts-expect-error A modal needs `onSubmit`. */}
      <Button modal={{ title: "Order", fields }} />
    </>
  );
  expect(typed).toBeFunction();
});

test("what a modal starts with can change without editing the message", async () => {
  await using bot = discord();
  let rename = (_name: string) => {};
  await bot.mount(
    view(() => {
      const [name, setName] = createSignal("Sam");
      rename = setName;
      return (
        <Button
          modal={{
            title: "Rename",
            fields: { name: field.text("Name", { value: name() }) },
            onSubmit: ({ fields }) => setName(fields.name),
          }}
        >
          Rename
        </Button>
      );
    }),
  );
  rename("Anna");
  await Bun.sleep(1);
  expect(bot.sent).toHaveLength(1);
  await bot.click().dispatch();
  expect(bot.opened[0]?.fields.name?.data.component).toMatchObject({ value: "Anna" });
});

test("a modal still works if the bot restarts while someone is typing", async () => {
  const definition = notebook();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(empty));
  const button = bot.id();
  await bot.click(button).dispatch();
  expect(bot.opened).toMatchObject([{ title: "Add a note", content: "Note 1" }]);
  expect(bot.opened[0]).not.toHaveProperty("onSubmit");
  expect(bot.sent).toHaveLength(1);

  const restarted = notebook();
  await bot.restart([restarted]);
  await bot.submit(button, { text: "Buy milk" }).dispatch();
  expect(bot.json()).toContain("Buy milk");
  expect((await bot.get(restarted, handle.id))?.state.notes).toEqual(["Buy milk"]);
});

test("only takes what Discord would let that user submit", async () => {
  const definition = notebook();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition({ ...empty, pinned: true }));
  const [add, clear] = [bot.id(0), bot.id(1)];

  const stranger = bot.submit(add, { text: "spam" });
  stranger.event.userId = "stranger";
  await stranger.dispatch();
  expect(stranger.replies).toEqual(["notYours"]);

  const wrongButton = bot.submit(clear, { text: "spam" });
  await wrongButton.dispatch();
  expect(wrongButton.replies).toEqual(["changed"]);

  await handle.setState((draft) => {
    draft.locked = true;
  });
  const locked = bot.submit(add, { text: "too late" });
  await locked.dispatch();
  expect(locked.replies).toEqual(["changed"]);

  await handle.end();
  const ended = bot.submit(add, { text: "too late" });
  await ended.dispatch();
  expect(ended.replies).toEqual(["expired"]);
  expect(handle.state.notes).toEqual([]);
  expect(bot.errors).toEqual([]);
});

test("keeps the state if `onSubmit` fails", async () => {
  const definition = notebook();
  await using bot = discord([definition]);
  const handle = await bot.mount(definition(empty));
  const broken = bot.submit(bot.id(), { text: "broken" });
  await broken.dispatch();
  expect(broken.replies).toEqual(["This view could not be updated."]);
  expect(bot.errors).toEqual([new Error("Can't write that down")]);
  expect(handle.state.notes).toEqual([]);
  await bot.submit(bot.id(), { text: "works" }).dispatch();
  expect(handle.state.notes).toEqual(["works"]);
});

test("opening a modal counts as using the view", async () => {
  const definition = notebook(200);
  await using bot = discord([definition], { resident: false });
  await bot.mount(definition(empty));
  const button = bot.id();
  await Bun.sleep(150);
  await bot.click(button).dispatch();
  expect(bot.scheduled).toHaveLength(2);
  await Bun.sleep(150);
  const form = bot.submit(button, { text: "Just in time" });
  // Another request, so the idle time comes from the store.
  await form.dispatch(bot.peer());
  expect(form.replies).toEqual([]);
  expect(bot.json()).toContain("Just in time");
});
