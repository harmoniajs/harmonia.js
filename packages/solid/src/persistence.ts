import { createStore, flush, reconcile, snapshot } from "solid-js";
import type { StateStore } from "harmonia.js";
import { save, storeKey, validateState, type SavedView, type Target } from "./record.js";
import { layout, type Frame } from "./tree.js";
import type { DurableRequest } from "./view.js";

type Lifetime = Pick<SavedView, "owner" | "idleAt" | "expiresAt">;

type State = SavedView["state"];

export async function createPersistence(
  store: StateStore,
  id: string,
  { definition, initial }: DurableRequest<State>,
  saved?: SavedView,
) {
  const data = await validateState(definition.state, initial);
  const [state, set] = createStore(structuredClone(data));

  function update(write: (draft: State) => void) {
    set((draft) => {
      write(draft);
    });
  }

  async function initialize(target: Target, frame: Frame, lifetime: Lifetime) {
    saved = await save(store, id, {
      ...target,
      ...lifetime,
      definition: definition.id,
      version: definition.version ?? 1,
      state: data,
      revision: frame.revision,
      layout: layout(frame),
      pending: false,
    });
  }

  // Persist first. If Discord fails, the next click or restore retries this exact revision.
  async function prepare(frame: Frame, idleAt: number | null) {
    if (!saved) throw new Error("Cannot update a view before its first reply");
    const next = await validateState(definition.state, snapshot(state));
    saved = await save(store, id, {
      ...saved,
      state: next,
      idleAt,
      revision: frame.revision,
      layout: layout(frame),
      pending: true,
    });
  }

  async function delivered() {
    if (saved?.pending) saved = await save(store, id, { ...saved, pending: false });
  }

  function rollback() {
    if (!saved) return;
    set(reconcile(structuredClone(saved.state)));
    flush();
  }

  return {
    definition,
    state,
    update,
    initialize,
    prepare,
    delivered,
    rollback,
    render: () => definition.render(state, set),
    get pending() {
      return saved?.pending;
    },
    clear: () => store.delete(storeKey(id)),
  };
}

export type Persistence = Awaited<ReturnType<typeof createPersistence>>;
