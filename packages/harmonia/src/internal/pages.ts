import { ComponentType } from "discord-api-types/v10";
import type { ButtonMakeOptions, ComponentLifetime } from "../component-settings.js";
import {
  pagesMarker,
  type LoadedPage,
  type PageControls,
  type PagesDefinition,
  type PagesOptions,
  type PagesResponse,
} from "../page-settings.js";
import type { StandardSchemaV1 } from "../schema.js";
import type { StateStore } from "../store.js";
import { buttonPayload } from "./component-payloads.js";
import { createComponent, lifetimeOf, storeKey } from "./component-state.js";
import { isPrimitive } from "./values.js";

/** The settings of `pages()`, once their types no longer matter. */
interface Config {
  readonly id: string;
  readonly lifetime?: ComponentLifetime;
  readonly size?: number;
  readonly state?: StandardSchemaV1;
  load?(context: object): LoadedPage<unknown> | Promise<LoadedPage<unknown>>;
  render(items: readonly unknown[], context: object): unknown;
}

/** A new message, which starts on its first page. */
interface Opening {
  readonly input: unknown;
  readonly shared: boolean;
}

/** One page of a saved message. */
interface Page {
  readonly token: string;
  readonly page: number;
  readonly shared: boolean;
  readonly state: unknown;
}

interface Request extends PagesResponse {
  readonly definition: PagesDefinition & Config & { readonly size: number };
  readonly show: Opening | Page;
}

/** The parts of a message that both runtimes have. */
interface Message {
  readonly content?: string;
  readonly components?: readonly unknown[];
}

interface Destination {
  /** The components that the app has registered. */
  readonly components: ReadonlyMap<string, { readonly definition: object }>;
  readonly store: StateStore;
  readonly userId?: string;
}

/** Creates what `load` and `render` receive besides the page. A shared page's `make()` shares too. */
type CreateContext = (shared: boolean) => object;

/** Checks a saved list, because the definition could have had `load` when it was saved. */
const list: StandardSchemaV1 = {
  "~standard": {
    version: 1,
    vendor: "harmonia.js",
    validate: (value) =>
      Array.isArray(value) ? { value } : { issues: [{ message: "Expected a list" }] },
  },
};

/** Creates the definition for either runtime, which types it. */
export function definePages(config: Config): any {
  const { id, size = 10, state, load } = config;
  if (!Number.isSafeInteger(size) || size < 1)
    throw new RangeError(`${id} needs a whole number of items per page, not ${size}`);

  const respond = (show: Request["show"]): Request => ({ [pagesMarker]: true, definition, show });

  function open(...args: unknown[]) {
    // Without a schema there's nothing for `load` to receive, so the options come first.
    const [input, options] = load && !state ? [undefined, ...args] : args;
    const { shared = false } = (options ?? {}) as PagesOptions;
    return respond({ input, shared });
  }

  const handler: PagesDefinition = {
    id,
    componentKind: "pages",
    type: ComponentType.Button,
    state: load ? state : list,
    update: true,
    // Loading can take longer than the three seconds that Discord waits.
    defer: !!load,
    build() {
      throw new Error(`Return ${id}() from a handler instead of using make()`);
    },
    read: ({ data }, shared) => ({ ...readPageId(data.custom_id), shared }),
    run: ({ token, page, shared, state }) => respond({ token, page, shared, state }),
  };
  const definition = Object.assign(open, config, handler, { size });
  return definition;
}

const pageId = (token: string, page: number) => `h:${token}:${page}`;

/** Reads which page a button goes to. */
export function readPageId(customId: string) {
  const [, token, page] = customId.split(":");
  return { token, page: Number(page) };
}

/** Creates the message for the pages that a handler returned. */
export async function showPages(
  response: PagesResponse,
  { components, store, userId }: Destination,
  createContext: CreateContext,
): Promise<any> {
  const { definition, show } = response as Request;
  if (components.get(definition.id)?.definition !== definition)
    throw new Error(`Register ${definition.id} in \`components\` before using it`);

  const context = createContext(show.shared);
  if ("token" in show) {
    const message = await createPage(definition, show, store, context);
    // An edit keeps what it doesn't mention, but nothing of the last page should stay.
    return { content: null, embeds: [], ...message };
  }
  const { input, shared } = show;
  const owner = { shared, ownerId: shared ? undefined : userId };
  const { token, state } = await createComponent(store, definition, input, owner);
  return createPage(definition, { token, page: 1, shared, state }, store, context);
}

/** Loads and renders a page, and saves where the next one starts. */
async function createPage(
  definition: Request["definition"],
  { token, page, state }: Page,
  store: StateStore,
  context: object,
) {
  const cursorKey = (page: number) => `${storeKey(token)}:${page}`;
  const { items, next, pageCount } = await loadPage();
  if (next && next !== true) await store.set(cursorKey(page + 1), next, lifetimeOf(definition));

  let placed = false;
  const controls: PageControls = {
    page,
    pageCount,
    previous: turnTo(page - 1, "◀", page > 1),
    next: turnTo(page + 1, "▶", !!next),
  };
  const reply = await definition.render(items, { ...context, ...controls, state });
  const message = (isPrimitive(reply, "string") ? { content: reply } : reply) as Message;
  // The rest would become a new message every time someone turns the page.
  if (message.content && message.content.length > 2000)
    throw new RangeError(`A page of ${definition.id} is over 2,000 characters`);

  const components = [...(message.components ?? [])];
  if (!placed && (page > 1 || next)) {
    const label = pageCount ? `Page ${page} of ${pageCount}` : `Page ${page}`;
    const position = buttonPayload(pageId(token, page), { label, disabled: true });
    const buttons = [controls.previous(), position, controls.next()];
    components.push({ type: ComponentType.ActionRow, components: buttons });
  }
  return { ...message, components };

  async function loadPage(): Promise<LoadedPage<unknown>> {
    if (!definition.load) return slice(state as unknown[], page, definition.size);
    const cursor = page > 1 ? await store.get(cursorKey(page)) : null;
    return definition.load({ ...context, state, page, cursor: cursor ?? undefined });
  }

  /** Creates `previous()` or `next()`. */
  function turnTo(page: number, label: string, exists: boolean) {
    return (options: ButtonMakeOptions = {}) => {
      placed = true;
      const look = options.emoji ? options : { label, ...options };
      return buttonPayload(pageId(token, page), {
        ...look,
        disabled: options.disabled || !exists,
      });
    };
  }
}

/** Takes a page from a list that was saved as a whole. */
function slice(items: readonly unknown[], page: number, size: number): LoadedPage<unknown> {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const end = page * size;
  return { items: items.slice(end - size, end), next: page < pageCount, pageCount };
}
