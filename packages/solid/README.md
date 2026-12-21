# @harmonia.js/solid

Solid JSX for reactive Discord messages, with serialized actions and restart-safe state.

```tsx
const counter = view({
  id: "counter",
  state: z.object({ count: z.number() }),
  durable: true,
  idle: "10m",
  render({ state, setState }) {
    return (
      <Message>
        <Text>
          <Bold>Counter:</Bold> {state.count}
        </Text>
        <Row>
          <Button action="increment" onClick={() => setState("count", (n) => n + 1)}>
            Increment
          </Button>
        </Row>
      </Message>
    );
  },
});

const count = command({
  name: "count",
  description: "Start a counter",
  run() {
    return counter({ count: 0 });
  },
});

export default defineModule({ commands: [count], views: [counter] });
```

Enable `integrations: [solid()]` in Harmonia once. It supplies the attached client, store, interaction routing, and message transport. The invoking user owns the view; pass `{ shared: true }` as the second argument to share it.

Without `onIdle`, expiry disables the displayed buttons and selects while preserving text, media, attachments, and layout. A custom `onIdle` replaces that behavior.

Use `await mount(counter, { count: 0 })` in a command when you need a handle, then retrieve it later with `await app.views.get(counter, id)`. Handles expose `setState`, `flush`, `end`, and `dispose`.

Compile with Solid's universal renderer (`generate: "universal"`, `moduleName: "@harmonia.js/solid"`) and run Node/Bun with `--conditions=browser` to select Solid's reactive implementation. No DOM is involved.

Durable views require a persistent store and non-ephemeral messages. Run one active manager per instance or use worker affinity. State is persisted; local signals and subscriptions are reconstructed. Idle cleanup for unloaded instances runs when they restore.

Non-durable views expire 15 minutes after the original interaction. Durable views default to 24 hours. Clicks do not extend these deadlines.

The package includes `examples/counter.tsx`. Alpha builds also include the Solid guide in `docs/solid.mdx`.
