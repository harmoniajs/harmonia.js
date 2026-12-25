import {
  ComponentType,
  TextInputStyle,
  type APIModalInteractionResponseCallbackData,
} from "discord-api-types/v10";
import type { ButtonOptions, ComponentLifetime } from "../component-settings.js";
import { milliseconds, type Duration } from "../duration.js";
import {
  pagesMarker,
  type JumpForm,
  type LoadedPage,
  type PageControls,
  type PagesDefinition,
  type PagesOptions,
  type PagesResponse,
} from "../page-settings.js";
import type { StandardSchemaV1 } from "../schema.js";
import type { StateStore } from "../store.js";
import { buttonPayload } from "./component-payloads.js";
import { componentId, createComponent, lifetimeOf, storeKey } from "./component-state.js";
import { callable } from "./drafts.js";
import { idlePage, longestIdle, type IdlePage } from "./idle-pages.js";
import { isPrimitive } from "./values.js";

/** The settings of `pages()`, once their types no longer matter. */
interface Config {
  readonly id: string;
  readonly lifetime?: ComponentLifetime;
  readonly idle?: Duration;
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

/** The form that asks for a page to jump to. */
interface Form {
  readonly token: string;
  /** The page that it was opened from. */
  readonly page: number;
  readonly pageCount: number;
  readonly shared: boolean;
}

interface Request extends PagesResponse {
  readonly definition: PagesDefinition & Config & { readonly size: number };
  readonly show: Opening | Page | Form;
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
  /** The app's texts for the form. */
  readonly form?: JumpForm | ((context: any) => JumpForm);
  /** What `load` and `render` receive besides the page. */
  readonly context: object;
  /** Saves the components that `render` puts on a page. Whoever can turn the page can use them. */
  save<Message>(message: Message, shared: boolean): Promise<Message>;
  /** Tells Discord that an edit is coming. */
  defer(): void | Promise<void>;
  /** Greys out a page's buttons at its deadline, unless someone turns the page first. */
  watch(page: IdlePage): void | Promise<void>;
}

/** The parts of a click or a submitted form that `pages()` needs, as Discord sends them. */
interface Submission {
  readonly custom_id: string;
  readonly components?: readonly { readonly component: { readonly value: string } }[];
}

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
  const { id, size = 10, state, load, idle } = config;
  if (!Number.isSafeInteger(size) || size < 1)
    throw new RangeError(`${id} needs a whole number of items per page, not ${size}`);
  if (idle !== undefined && milliseconds(idle) > longestIdle)
    throw new RangeError(`${id} can be idle for up to 15 minutes, not ${idle}`);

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
    type: "pages",
    state: load ? state : list,
    update: true,
    read({ data }, shared) {
      const { custom_id, components: [field] = [] } = data as Submission;
      return { ...readPageId(custom_id), shared, typed: field?.component.value };
    },
    run({ token, page, pageCount, typed, shared, state }) {
      if (!pageCount) return respond({ token, page, shared, state });
      if (typed === undefined) return respond({ token, page, pageCount, shared });
      const wanted = Number.parseInt(typed, 10) || page;
      const nearest = Math.min(Math.max(wanted, 1), pageCount);
      return respond({ token, page: nearest, shared, state });
    },
  };
  const definition = callable(open, { ...config, ...handler, size });
  return definition;
}

/** The ID of the form's input. */
export const pageField = "page";

/** Identifies the button to a page. */
const pageId = (token: string, page: number) => `${componentId(token)}:${page}`;

/** Identifies the form that was opened from a page, and the button that opens it. */
const formId = (token: string, page: number, pageCount: number) =>
  `${pageId(token, page)}:${pageCount}`;

/** Reads the page from either kind of ID. Only a form's has a `pageCount`. */
export function readPageId(customId: string) {
  const [, token, page, pageCount] = customId.split(":");
  return { token, page: Number(page), pageCount: pageCount && Number(pageCount) };
}

/** Creates the message for the pages that a handler returned, or the form to jump to one. */
export async function showPages(response: PagesResponse, destination: Destination): Promise<any> {
  const { components, store, userId, form, context, defer, watch } = destination;
  const { definition, show } = response as Request;
  if (components.get(definition.id)?.definition !== definition)
    throw new Error(`Register ${definition.id} in \`components\` before using it`);

  if ("pageCount" in show) return createForm(show, form instanceof Function ? form(context) : form);
  if ("token" in show) {
    // Loading can take longer than the three seconds that Discord waits.
    if (definition.load) await defer();
    // An edit keeps what it doesn't mention, but nothing of the last page should stay.
    return { content: null, embeds: [], ...(await create(show)) };
  }
  const { input, shared } = show;
  const owner = { shared, ownerId: shared ? undefined : userId };
  const { token, state } = await createComponent(store, definition, input, owner);
  return create({ token, page: 1, shared, state });

  async function create(page: Page) {
    const message = await createPage(definition, page, destination);
    const { idle } = definition;
    const unused = idle && idlePage(page.token, milliseconds(idle), message.components);
    if (unused) await watch(unused);
    return message;
  }
}

function createForm(
  { token, page, pageCount }: Form,
  { title = "Go to a page", label = "Page number" }: JumpForm = {},
): APIModalInteractionResponseCallbackData {
  const component = {
    type: ComponentType.TextInput as const,
    custom_id: pageField,
    style: TextInputStyle.Short,
    placeholder: `1-${pageCount}`,
    max_length: String(pageCount).length,
  };
  return {
    custom_id: formId(token, page, pageCount),
    title,
    components: [{ type: ComponentType.Label, label, component }],
  };
}

/** Loads and renders a page, and saves where the next one starts. */
async function createPage(
  definition: Request["definition"],
  { token, page, shared, state }: Page,
  { store, context, save }: Destination,
) {
  const cursorKey = (page: number) => `${storeKey(token)}:${page}`;
  const saved = definition.load && page > 1 ? await store.get(cursorKey(page)) : null;
  const cursor = saved ?? undefined;
  const { items, next, pageCount } = definition.load
    ? await definition.load({ ...context, state, page, cursor })
    : slice(state as unknown[], page, definition.size);
  const nextCursor = next === true ? undefined : next;
  if (nextCursor) await store.set(cursorKey(page + 1), nextCursor, lifetimeOf(definition));

  let placed = false;
  // With cursors, a page can only be loaded after the one before it.
  const canJump = !!pageCount && pageCount > 1 && !cursor && !nextCursor;
  const position = pageCount ? `Page ${page} of ${pageCount}` : `Page ${page}`;
  const controls: PageControls = {
    page,
    pageCount,
    previous: control(pageId(token, page - 1), "◀", page > 1),
    next: control(pageId(token, page + 1), "▶", !!next),
    jump: control(formId(token, page, pageCount ?? 0), position, canJump),
  };
  const rendered = await definition.render(items, { ...context, ...controls, state });
  const reply = await save(rendered, shared);
  const message = (isPrimitive(reply, "string") ? { content: reply } : reply) as Message;
  // The rest would become a new message every time someone turns the page.
  if (message.content && message.content.length > 2000)
    throw new RangeError(`A page of ${definition.id} is over 2,000 characters`);

  const components = [...(message.components ?? [])];
  if (!placed && (page > 1 || next)) {
    const buttons = [controls.previous(), controls.jump(), controls.next()];
    components.push({ type: ComponentType.ActionRow, components: buttons });
  }
  return { ...message, components };

  /** Creates `previous()`, `next()` or `jump()`. */
  function control(customId: string, label: string, enabled: boolean) {
    return (options: ButtonOptions = {}) => {
      placed = true;
      const look = options.emoji ? options : { label, ...options };
      return buttonPayload(customId, { ...look, disabled: options.disabled || !enabled });
    };
  }
}

/** Takes a page from a list that was saved as a whole. */
function slice(items: readonly unknown[], page: number, size: number): LoadedPage<unknown> {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const end = page * size;
  return { items: items.slice(end - size, end), next: page < pageCount, pageCount };
}
