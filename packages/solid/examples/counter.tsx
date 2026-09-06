import { command, defineModule } from "harmonia.js";
import { createMemo } from "solid-js";
import { z } from "zod";
import { Bold, Button, Container, Message, Row, Text, view } from "../src/index.js";

export const counter = view({
  id: "counter",
  state: z.object({ count: z.number().int().nonnegative() }),
  durable: true,
  idle: "10m",
  render({ state, setState, end }) {
    const doubled = createMemo(() => state.count * 2);
    return (
      <Message>
        <Container accentColor={state.count ? "#57f287" : "#5865f2"}>
          <Text>
            <Bold>Counter:</Bold> {state.count}
          </Text>
          <Text>**Doubled:** {doubled()}</Text>
          <Row>
            <Button action="increment" onClick={() => setState("count", (count) => count + 1)}>
              Increment
            </Button>
            <Button
              action="finish"
              style="secondary"
              onClick={() => {
                end(() => (
                  <Message>
                    <Text>Finished at {state.count}.</Text>
                  </Message>
                ));
              }}
            >
              Finish
            </Button>
          </Row>
        </Container>
      </Message>
    );
  },
});

const count = command({
  name: "count",
  description: "Start a persistent counter",
  run() {
    return counter({ count: 0 });
  },
});

export default defineModule({ commands: [count], views: [counter] });
