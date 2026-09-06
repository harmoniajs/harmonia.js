import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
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
  StringSelect,
  UserSelect,
  RoleSelect,
  ChannelSelect,
  MentionableSelect,
  LinkButton,
  Section,
  Thumbnail,
  MediaGallery,
  MediaItem,
  File,
  view,
} from "../src/index.js";

export const counter = (cleanup: () => void = () => {}) =>
  view({
    id: "counter",
    state: z.object({ count: z.number().int().min(0), visible: z.boolean() }),
    render({ state, setState }) {
      onCleanup(cleanup);
      const doubled = createMemo(() => state.count * 2);
      return (
        <Message>
          <Container accentColor={state.count ? "#57f287" : "#5865f2"}>
            <Text>
              <Bold>Counter:</Bold> {state.count} / {doubled()}
            </Text>
            <Show when={state.visible}>
              <Row>
                <Button action="increment" onClick={() => setState("count", (count) => count + 1)}>
                  Increment
                </Button>
                <Button action="hide" onClick={() => setState("visible", false)}>
                  Hide
                </Button>
                <Button action="invalid" onClick={() => setState("count", -1)}>
                  Invalid
                </Button>
              </Row>
            </Show>
          </Container>
        </Message>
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
  return view({
    id: "background",
    state: z.object({ title: z.string() }),
    render({ state }) {
      const [items, setItems] = createSignal([1, 2]);
      update(setItems);
      onCleanup(cleanup);
      return (
        <Message>
          <Text>{state.title}</Text>
          <For each={items()}>{(item) => <Text>{item}</Text>}</For>
        </Message>
      );
    },
  });
}

export function invalidLayout() {
  return (
    <Message>
      <Text>
        <Row>
          <LinkButton href="https://example.com">Open</LinkButton>
        </Row>
      </Text>
    </Message>
  );
}

export function media() {
  return (
    <Message>
      <Container>
        <Section>
          <Text>Profile</Text>
          <Thumbnail url="https://example.com/a.png" />
        </Section>
        <MediaGallery>
          <MediaItem url="https://example.com/b.png" description="Preview" />
        </MediaGallery>
        <File url="attachment://report.txt" />
      </Container>
    </Message>
  );
}

export function selects() {
  return view({
    id: "selects",
    state: z.object({ value: z.string() }),
    render({ state, setState }) {
      return (
        <Message>
          <Text>{state.value}</Text>
          <Row>
            <StringSelect action="choose" onChange={({ values }) => setState("value", values[0]!)}>
              <Option value="one">One</Option>
              <Option value="two">Two</Option>
            </StringSelect>
          </Row>
          <Row>
            <UserSelect action="user" onChange={() => {}} />
          </Row>
          <Row>
            <RoleSelect action="role" onChange={() => {}} />
          </Row>
          <Row>
            <ChannelSelect action="channel" channelTypes={[0]} onChange={() => {}} />
          </Row>
          <Row>
            <MentionableSelect action="mentionable" onChange={() => {}} />
          </Row>
        </Message>
      );
    },
  });
}

export function slowCounter(wait: Promise<void>) {
  return view({
    id: "slow",
    state: z.object({ count: z.number() }),
    render({ state, setState }) {
      return (
        <Message>
          <Text>{state.count}</Text>
          <Row>
            <Button
              action="slow"
              onClick={async () => {
                await wait;
                setState("count", (count) => count + 1);
              }}
            >
              Wait
            </Button>
          </Row>
        </Message>
      );
    },
  });
}

export function expiring(cleanup: () => void) {
  return view({
    ...counter(cleanup),
    id: "expiring",
    idle: 50,
    onIdle: (handle) =>
      handle.end(() => (
        <Message>
          <Text>Expired</Text>
        </Message>
      )),
  });
}

export function oversized() {
  return view({
    id: "oversized",
    state: z.object({ text: z.string() }),
    render({ state }) {
      return (
        <Message>
          <Text>{state.text}</Text>
        </Message>
      );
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
  return view({
    id: "finishable",
    state: z.object({ count: z.number() }),
    render({ state, setState, end }) {
      onCleanup(cleanup);
      return (
        <Message>
          <Text>{state.count}</Text>
          <Row>
            <Button
              action="finish"
              onClick={() => {
                setState("count", (count) => count + 1);
                end(() => (
                  <Message>
                    <Text>Done: {state.count}</Text>
                  </Message>
                ));
              }}
            >
              Finish
            </Button>
          </Row>
        </Message>
      );
    },
  });
}
