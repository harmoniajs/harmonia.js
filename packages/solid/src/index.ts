import {
  createViewResponse,
  type ViewMountOptions,
  type ViewResponse,
} from "harmonia.js/integrations";
import type { Element } from "solid-js";
import { integration } from "./integration.js";
import type { DurableRequest, LiveRequest } from "./view.js";
import { milliseconds } from "./lifecycle.js";
import type {
  DurableHandle,
  DurableOptions,
  DurableView,
  ViewHandle,
  ViewOptions,
} from "./view.js";

export { useView, type ViewControls } from "./context.js";
export { render, type MessagePayload } from "./serialize.js";
export type { ActionEvent, ActionHandler } from "./node.js";
export type { Duration } from "./lifecycle.js";
export type {
  DurableHandle,
  DurableOptions,
  DurableView,
  ViewHandle,
  ViewOptions,
} from "./view.js";
export type { Element } from "solid-js";
export {
  Button,
  ChannelSelect,
  Container,
  Divider,
  File,
  Gallery,
  Media,
  MentionableSelect,
  Message,
  Option,
  RoleSelect,
  Row,
  Section,
  Select,
  Text,
  Thumbnail,
  UserSelect,
} from "./components.js";
export type * from "./components.js";
export {
  Bold,
  Br,
  Code,
  CodeBlock,
  Emoji,
  Heading,
  Italic,
  Link,
  List,
  ListItem,
  Literal,
  Mention,
  Quote,
  Spoiler,
  Strikethrough,
  Subtext,
  Timestamp,
  Underline,
} from "./format.js";
export type * from "./format.js";

/**
 * Creates a message that updates when its signals change. It lives in memory for up to 15 minutes,
 * so it needs a process that keeps running. Use {@link durable} for anything longer.
 *
 * @param render - Renders the message.
 * @param options - Who can use the controls, and when to end an unused view.
 * @returns The view, for a handler to return or pass to `mount()`.
 *
 * @example
 * ```tsx
 * return view(() => {
 *   const [count, setCount] = createSignal(0);
 *   return <Button onClick={() => setCount((n) => n + 1)}>Count: {count()}</Button>;
 * });
 * ```
 */
export function view(render: () => Element, options: ViewOptions = {}): ViewResponse<ViewHandle> {
  return createViewResponse<{ live: LiveRequest }, ViewHandle>(integration, options, {
    live: { render, ...options },
  });
}

/**
 * Defines a view that keeps working after a restart, for 24 hours unless you set a `lifetime`.
 * Register it in a module's `views`.
 *
 * @typeParam State - The saved state, inferred from the schema.
 * @param options - The view's ID, state schema and component.
 * @returns The definition. Call it with the first state to create a view.
 * @throws TypeError or RangeError if the ID, `version`, `lifetime` or `idle` is invalid.
 *
 * @example
 * ```tsx
 * const counter = durable({
 *   id: "counter",
 *   state: z.object({ count: z.number() }),
 *   render(state, setState) {
 *     const add = () => setState((draft) => { draft.count++; });
 *     return <Button onClick={add}>Count: {state.count}</Button>;
 *   },
 * });
 *
 * // In a handler:
 * return counter({ count: 0 });
 * ```
 */
export function durable<State extends object>(options: DurableOptions<State>): DurableView<State> {
  if (!/^[\w:-]{1,100}$/.test(options.id)) throw new TypeError("Invalid durable view ID");
  const version = options.version ?? 1;
  if (!Number.isSafeInteger(version) || version < 1)
    throw new RangeError("View versions must be positive integers");
  if (options.idle !== undefined) milliseconds(options.idle);
  if (options.lifetime != null) milliseconds(options.lifetime);
  const response = (initial: State, sharing: ViewMountOptions = {}) =>
    createViewResponse<DurableRequest<State>, DurableHandle<State>>(integration, sharing, {
      definition,
      initial,
    });
  const definition: DurableView<State> = Object.assign(response, options, { integration, version });
  return definition;
}
