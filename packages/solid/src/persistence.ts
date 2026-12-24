import { createStore, flush, reconcile, snapshot } from "solid-js";
import type { StateStore } from "harmonia.js/integrations";
import { storeKey, validateState, type SavedView } from "./record.js";
import { layout, type Frame } from "./tree.js";
import type { DurableRequest } from "./view.js";

type State = SavedView["state"];
type Details = Omit<SavedView, "definition" | "version" | "state" | "revision" | "layout">;

/** The view has to be loaded again, such as when another request or process saved it first. */
export class StaleView extends Error {
  override name = "StaleView";
  constructor() {
    super("This handle is out of date. Look up the view again with `app.views`.");
  }
}

/** @param encoded - The saved record this view was restored from. */
export async function createPersistence(
  store: StateStore,
  id: string,
  { definition, initial }: DurableRequest<State>,
  encoded: string | null = null,
) {
  const key = storeKey(id);
  let saved = await validateState(definition.state, initial);
  const [state, set] = createStore(structuredClone(saved));

  async function write(next: string | null, lifetime: number | null) {
    if (store.compareAndSet) {
      if (!(await store.compareAndSet(key, encoded, next, lifetime))) throw new StaleView();
    } else if (next === null) await store.delete(key);
    else await store.set(key, next, lifetime);
    encoded = next;
  }

  return {
    definition,
    state,
    render: () => definition.render(state, set),
    update(change: (draft: State) => void) {
      set((draft) => {
        change(draft);
      });
    },
    async save(frame: Frame, details: Details) {
      const next = await validateState(definition.state, snapshot(state));
      const record: SavedView = {
        ...details,
        definition: definition.id,
        version: definition.version ?? 1,
        state: next,
        revision: frame.revision,
        layout: await layout(frame),
      };
      const { expiresAt } = record;
      await write(JSON.stringify(record), expiresAt === null ? null : expiresAt - Date.now());
      saved = next;
    },
    /** Only stores with `compareAndSet()` can be shared, so the others have nothing newer. */
    isOutdated: async () => !!store.compareAndSet && (await store.get(key)) !== encoded,
    rollback() {
      set(reconcile(structuredClone(saved)));
      flush();
    },
    clear: () => write(null, null),
  };
}

export type Persistence = Awaited<ReturnType<typeof createPersistence>>;
