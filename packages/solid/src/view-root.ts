import { createRoot, getOwner } from "solid-js";
import { createStore, type SetStoreFunction } from "solid-js/store";
import { createTree, type Element } from "./renderer.js";
import type { ViewOptions } from "./definition.js";

export interface RootLifecycle {
  changed(): void;
  assertAction(): void;
  end(replacement?: () => Element): void;
}

export function createViewRoot<State extends object>(
  definition: ViewOptions<State>,
  initial: State,
  lifecycle: RootLifecycle,
) {
  let dispose = () => {};
  try {
    const root = createRoot((cleanup) => {
      dispose = cleanup;
      const [state, set] = createStore(initial);
      // SAFETY: preserve Solid's setter overloads while forwarding the same arguments.
      const setState = ((...args: any[]) => {
        lifecycle.assertAction();
        // SAFETY: args came from the overloaded SetStoreFunction exposed to the component.
        (set as (...values: any[]) => void)(...args);
      }) as SetStoreFunction<State>;
      const end = (replacement?: () => Element) => {
        lifecycle.assertAction();
        lifecycle.end(replacement);
      };
      const tree = createTree(
        () => definition.render({ state, setState, end, dispose: () => end() }),
        lifecycle.changed,
      );
      return { state, set, tree, owner: getOwner() };
    });
    return { ...root, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
