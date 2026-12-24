import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { z } from "zod";
import {
  Bold,
  Br,
  Button,
  Code,
  CodeBlock,
  Container,
  Heading,
  Link,
  List,
  ListItem,
  Literal,
  Message,
  Row,
  Text,
  Timestamp,
  Option,
  Select,
  UserSelect,
  RoleSelect,
  ChannelSelect,
  MentionableSelect,
  Section,
  Thumbnail,
  Gallery,
  Media,
  File,
  durable,
  useView,
  view,
} from "../src/index.js";

export const counter = (cleanup: () => void = () => {}) =>
  durable({
    id: "counter",
    state: z.object({ count: z.number().int().min(0), visible: z.boolean() }),
    render(state, setState) {
      onCleanup(cleanup);
      const doubled = createMemo(() => state.count * 2);
      return (
        <Container accentColor={state.count ? "#57f287" : "#5865f2"}>
          <Text>
            <Bold>Counter:</Bold> {state.count} / {doubled()}
          </Text>
          <Show when={state.visible}>
            <Row>
              <Button
                onClick={() =>
                  setState((draft) => {
                    draft.count++;
                  })
                }
              >
                Increment
              </Button>
              <Button
                onClick={() =>
                  setState((draft) => {
                    draft.visible = false;
                  })
                }
              >
                Hide
              </Button>
              <Button
                onClick={() =>
                  setState((draft) => {
                    draft.count = -1;
                  })
                }
              >
                Invalid
              </Button>
            </Row>
          </Show>
        </Container>
      );
    },
  });

export function formatting() {
  return (
    <Message>
      <Text>
        <Heading level={2}>Counter</Heading>
        <Bold>Value:</Bold> 2 **raw**
        <Br />
        <Literal>{"*untrusted*"}</Literal>
        <Br />
        <Code>{"a`b"}</Code>
        <CodeBlock language="ts">{"const x = `value`;"}</CodeBlock>
        <List ordered>
          <ListItem>One</ListItem>
          <ListItem>Two</ListItem>
        </List>
        <Link href="https://example.com/a(b)">Open</Link>
        <Br />
        <Timestamp value={0} format="relative" />
      </Text>
    </Message>
  );
}

export function background(
  update: (write: (value: number[]) => void) => void,
  cleanup: () => void,
) {
  return view(
    () => {
      const [items, setItems] = createSignal([1, 2]);
      update(setItems);
      onCleanup(cleanup);
      return (
        <Message>
          <Section accessory={<Thumbnail url={`https://example.com/${items().length}.png`} />}>
            Progress
          </Section>
          <For each={items()}>{(item) => <Text>{item}</Text>}</For>
        </Message>
      );
    },
    { shared: true },
  );
}

export function invalidLayout() {
  return (
    <Message>
      <Text>
        <Row>
          <Button href="https://example.com">Open</Button>
        </Row>
      </Text>
    </Message>
  );
}

export function media() {
  return (
    <Message files={[{ attachment: Buffer.from("hello"), name: "report.txt" }]}>
      <Container>
        <Section accessory={<Thumbnail url="https://example.com/a.png" />}>
          <Text>Profile</Text>
        </Section>
        <Gallery>
          <Media url="https://example.com/b.png" description="Preview" />
        </Gallery>
        <File url="attachment://report.txt" />
      </Container>
    </Message>
  );
}

export function selects() {
  return view(() => {
    const [value, setValue] = createSignal("Choose");
    return (
      <>
        <Text>{value()}</Text>
        <Select onChange={({ values }) => setValue(values[0]!)}>
          <Option value="one">One</Option>
          <Option value="two">Two</Option>
        </Select>
        <UserSelect disabled onChange={() => setValue("disabled")} />
        <RoleSelect onChange={() => {}} />
        <ChannelSelect channelTypes={[0]} onChange={() => {}} />
        <MentionableSelect onChange={() => {}} />
      </>
    );
  });
}

export function slowCounter(wait: Promise<void>) {
  return view(() => {
    const [count, setCount] = createSignal(0);
    async function add() {
      await wait;
      setCount((n) => n + 1);
    }
    return <Button onClick={add}>Wait {count()}</Button>;
  });
}

export function expiring(cleanup: () => void) {
  return durable({
    ...counter(cleanup),
    id: "expiring",
    idle: 50,
    onIdle: () => <Text>Expired</Text>,
  });
}

export function oversized() {
  return durable({
    id: "oversized",
    state: z.object({ text: z.string() }),
    render(state) {
      return <Text>{state.text}</Text>;
    },
  });
}

export function staticCleanup(cleanup: () => void) {
  onCleanup(cleanup);
  return (
    <Message>
      <Text>Snapshot</Text>
    </Message>
  );
}

export function finishable(cleanup: () => void) {
  return durable({
    id: "finishable",
    state: z.object({ count: z.number() }),
    render(state, setState) {
      const { end } = useView();
      onCleanup(cleanup);
      function finish() {
        setState((draft) => {
          draft.count++;
        });
        end(() => <Text>Done: {state.count}</Text>);
      }
      return <Button onClick={finish}>Finish</Button>;
    },
  });
}

export function settling() {
  return durable({
    id: "settling",
    state: z.object({ count: z.number() }),
    render(state, setState) {
      const [label, setLabel] = createSignal("Loading");
      createEffect(
        () => {},
        () => void setLabel("Ready"),
      );
      function add() {
        setState((draft) => {
          draft.count++;
        });
      }
      return (
        <Button onClick={add}>
          {label()} {state.count}
        </Button>
      );
    },
  });
}

/** Everyone has one vote. `closed` greys out the buttons, and "End" shows how many voted. */
export const poll = durable({
  id: "poll",
  state: z.object({ votes: z.record(z.string(), z.string()), closed: z.boolean() }),
  render(state, setState) {
    const { end } = useView();
    const count = (choice: string) =>
      Object.values(state.votes).filter((vote) => vote === choice).length;
    const finish = () => end(() => <Text>Votes: {Object.keys(state.votes).length}</Text>);
    return (
      <Row>
        <For each={["yes", "no"]}>
          {(choice) => (
            <Button
              id={choice}
              disabled={state.closed}
              onClick={({ userId }) =>
                setState((draft) => {
                  draft.votes[userId] = choice;
                })
              }
            >
              {choice}: {count(choice)}
            </Button>
          )}
        </For>
        <Button id="end" onClick={finish}>
          End
        </Button>
      </Row>
    );
  },
});
