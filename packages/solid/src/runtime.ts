import { createMemo } from "solid-js";

// Discord JSX only has components. The compiler never needs DOM or element mutation helpers.
export {
  createComponent,
  merge as mergeProps,
  For,
  Repeat,
  Show,
  Switch,
  Match,
  Errored,
  Loading,
  Reveal,
} from "solid-js";

export function memo<T>(read: () => T) {
  return createMemo(read, { sync: true });
}
