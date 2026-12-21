import { Bold, Button, Container, Row, Text, durable, useView } from "@harmonia.js/solid";
import { command, defineModule } from "harmonia.js";
import { z } from "zod";

export const counter = durable({
  id: "counter",
  state: z.object({ count: z.number().int().nonnegative() }),
  idle: "10m",
  render(state, setState) {
    const { end } = useView();
    function increment() {
      setState((draft) => {
        draft.count++;
      });
    }

    return (
      <Container accentColor="#5865f2">
        <Bold>Counter:</Bold> {state.count}
        <Row>
          <Button onClick={increment}>Increment</Button>
          <Button
            style="secondary"
            onClick={() => end(() => <Text>Finished at {state.count}.</Text>)}
          >
            Finish
          </Button>
        </Row>
      </Container>
    );
  },
});

const count = command({
  name: "count",
  description: "Start a persistent counter",
  run: () => counter({ count: 0 }),
});

export default defineModule({ commands: [count], views: [counter] });
