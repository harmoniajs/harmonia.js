import { Bold, Br, Button, Container, Heading, Row, Text, durable } from "@harmonia.js/solid";
import { command, defineModule, field, modal } from "harmonia.js";
import { For } from "solid-js";
import { z } from "zod";

// 1. /poll opens a form.
const poll = command({
  name: "poll",
  description: "Ask everyone a question",
  run: ({ open }) => open(form),
});

// 2. The form posts the poll, for everyone to vote on.
const form = modal({
  id: "new-poll",
  title: "New poll",
  fields: {
    question: field.text("Question", { maxLength: 200 }),
    first: field.text("First choice", { maxLength: 80 }),
    second: field.text("Second choice", { maxLength: 80 }),
    third: field.text("Third choice", { maxLength: 80 }).optional(),
    fourth: field.text("Fourth choice", { maxLength: 80 }).optional(),
  },
  run({ fields }) {
    const { question, first, second, third, fourth } = fields;
    const choices = [first, second, third, fourth].filter((choice) => choice !== undefined);
    return results({ question, choices, votes: {} }, { shared: true });
  },
});

// 3. A click saves the vote, and the message updates by itself.
const results = durable({
  id: "poll",
  lifetime: "7d",
  state: z.object({
    question: z.string(),
    choices: z.array(z.string()),
    votes: z.record(z.string(), z.number()),
  }),
  render(state, setState) {
    function vote(user: string, choice: number) {
      setState((draft) => {
        draft.votes[user] = choice;
      });
    }

    return (
      <Container accentColor="#5865f2">
        <Heading level={2}>{state.question}</Heading>
        <For each={state.choices}>
          {(label, index) => (
            <Choice label={label} index={index()} votes={Object.values(state.votes)} />
          )}
        </For>
        <Row>
          <For each={state.choices}>
            {(label, index) => (
              // The ID makes every vote count, even if many people click at once.
              <Button id={`choice-${index()}`} onClick={({ userId }) => vote(userId, index())}>
                {label}
              </Button>
            )}
          </For>
        </Row>
      </Container>
    );
  },
});

/** A choice with its number of votes and a bar. */
function Choice(props: { label: string; index: number; votes: number[] }) {
  const count = () => props.votes.filter((vote) => vote === props.index).length;
  const filled = () => Math.round((count() / (props.votes.length || 1)) * 10);
  return (
    <Text>
      <Bold>{props.label}</Bold> ({count()})
      <Br />
      {"▰".repeat(filled())}
      {"▱".repeat(10 - filled())}
    </Text>
  );
}

export default defineModule({
  name: "poll",
  commands: [poll],
  components: [form],
  views: [results],
});
