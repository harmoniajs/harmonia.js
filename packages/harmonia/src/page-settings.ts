import type { APIButtonComponentWithCustomId } from "discord-api-types/v10";
import type { ButtonMakeOptions, ComponentLifetime, ComponentState } from "./component-settings.js";
import type { Duration } from "./duration.js";
import { hasProperty } from "./internal/values.js";
import type { SchemaInput, StandardSchemaV1 } from "./schema.js";

type Schema = StandardSchemaV1 | undefined;

export const pagesMarker = Symbol("harmonia.pages");

/** Pages to send. Create them by calling what `pages()` returned, and return them from a handler. */
export interface PagesResponse {
  readonly [pagesMarker]: true;
}

export function isPagesResponse(cause: unknown): cause is PagesResponse {
  return hasProperty(cause, pagesMarker, (marker): marker is true => marker === true);
}

/** Options for one message with pages. */
export interface PagesOptions {
  /**
   * Lets anyone turn the page, not only the user who opened it.
   *
   * @defaultValue false
   */
  readonly shared?: boolean;
}

/** What `load` returns. */
export interface LoadedPage<Item> {
  /** The page's items. */
  readonly items: readonly Item[];
  /**
   * Where the next page starts, for `load` to receive as `cursor`. If you only need the page's
   * number, it's whether there is a next page. Leave it out on the last one.
   */
  readonly next?: string | boolean | null;
  /** How many pages there are, if you know. It's only shown, and `next` still decides. */
  readonly pageCount?: number;
}

/** Which page `load` has to load. */
export interface PageRequest {
  /** The page's number. The first is `1`. */
  page: number;
  /** The `next` that you returned for the page before this one, if it was text. */
  cursor?: string;
}

/** What `render` receives besides the items. */
export interface PageControls {
  /** The page's number. The first is `1`. */
  page: number;
  /** How many pages there are. With `load`, it's missing unless you returned it. */
  pageCount?: number;
  /**
   * Creates the button to the page before this one, which is `◀` by default. It's greyed out on the
   * first page. If you place a button, Harmonia doesn't add its own.
   */
  previous(options?: ButtonMakeOptions): APIButtonComponentWithCustomId;
  /**
   * Creates the button to the next page, which is `▶` by default. It's greyed out on the last page.
   * If you place a button, Harmonia doesn't add its own.
   */
  next(options?: ButtonMakeOptions): APIButtonComponentWithCustomId;
  /**
   * Creates the button that asks for a page to jump to, which is `Page 2 of 7` by default. It's
   * greyed out without a `pageCount`, or if `load` needs a `cursor`. If you place a button, Harmonia
   * doesn't add its own.
   */
  jump(options?: ButtonMakeOptions): APIButtonComponentWithCustomId;
}

/** The texts of the form that asks for a page to jump to. */
export interface JumpForm {
  /**
   * The form's title, up to 45 characters.
   *
   * @defaultValue "Go to a page"
   */
  readonly title?: string;
  /**
   * The text above the input, up to 45 characters.
   *
   * @defaultValue "Page number"
   */
  readonly label?: string;
}

interface CommonConfig {
  /** A unique ID, saved with every message. Renaming it breaks messages already sent. */
  readonly id: string;
  /**
   * How long the buttons work after the message is sent.
   *
   * @defaultValue "24h"
   */
  readonly lifetime?: ComponentLifetime;
  /**
   * Greys out the buttons once nobody has turned the page for this long, such as `"5m"`. The longest
   * is 15 minutes. Over HTTP, this needs `schedule` or `resident`.
   */
  readonly idle?: Duration;
}

/** Settings for a list that you already have. */
export interface ListPagesConfig<Item, Context, Reply> extends CommonConfig {
  /**
   * How many items a page has.
   *
   * @defaultValue 10
   */
  readonly size?: number;
  readonly state?: never;
  readonly load?: never;
  /** Creates the message for a page. If the list is empty, it's called once without items. */
  render(items: Item[], context: Context & PageControls): Reply | Promise<Reply>;
}

/** Settings for a list that's loaded one page at a time. */
export interface LoadedPagesConfig<
  State extends Schema,
  Item,
  Context,
  Reply,
> extends CommonConfig {
  /**
   * Validates what `load` needs to know, such as what to search for. Works with Zod, Valibot,
   * ArkType and any other Standard Schema library.
   */
  readonly state?: State;
  readonly size?: never;
  /** Loads a page, for the first message and whenever someone turns the page. */
  load(
    context: Context & PageRequest & { state: ComponentState<State> },
  ): LoadedPage<Item> | Promise<LoadedPage<Item>>;
  /** Creates the message for a page. */
  render(
    items: Item[],
    context: Context & PageControls & { state: ComponentState<State> },
  ): Reply | Promise<Reply>;
}

/** What `pages()` returns. Register it in a module's `components`. */
export interface PagesDefinition {
  readonly id: string;
  readonly componentKind: "pages";
  readonly type: "pages";
  readonly state?: StandardSchemaV1;
  readonly lifetime?: ComponentLifetime;
  readonly update: boolean;
  runtime?: object;
  /** @internal */
  build(): never;
  /** @internal */
  read(interaction: { readonly data: object }, shared: boolean): object;
  /** @internal */
  run(context: any): PagesResponse;
}

/** `never` for anything that JSON changes, such as a `Date` or a Discord.js object. */
export type Json<Value> = Value extends
  | { toJSON(...args: any): unknown }
  | Function
  | bigint
  | symbol
  ? never
  : Value extends object
    ? { readonly [Key in keyof Value]: Json<Value[Key]> }
    : Value;

/** Pages of a list that you already have. */
export interface ListPages<Item> extends PagesDefinition {
  /**
   * @param items - The whole list. It's saved as JSON until the buttons stop working.
   * @param options - Who can turn the page.
   * @returns The pages, for a handler to return.
   */
  (items: readonly Json<Item>[], options?: PagesOptions): PagesResponse;
}

/** Pages of a list that's loaded one page at a time. */
export interface LoadedPages<State extends Schema> extends PagesDefinition {
  /**
   * @param args - What `load` receives as `state`, if there's a schema, and who can turn the page.
   * @returns The pages, for a handler to return.
   */
  (
    ...args: State extends StandardSchemaV1
      ? [state: SchemaInput<State>, options?: PagesOptions]
      : [options?: PagesOptions]
  ): PagesResponse;
}

/** The type of `pages()`. */
export interface PagesFactory<Context, Reply> {
  /**
   * Shows a list one page at a time, and loads each page when someone gets to it. Register it in a
   * module's `components`.
   *
   * @param config - How to load and show a page. Put `load` before `render`, so TypeScript knows
   * the type of the items.
   * @returns The definition. Call it in a handler and return the result.
   *
   * @example
   * ```ts
   * const issues = pages({
   *   id: "issues",
   *   async load({ cursor }) {
   *     const { issues, nextCursor } = await api.issues({ after: cursor });
   *     return { items: issues, next: nextCursor };
   *   },
   *   render: (issues) => issues.map((issue) => `#${issue.number} ${issue.title}`).join("\n"),
   * });
   *
   * // In a handler:
   * return issues();
   * ```
   */
  <Item, State extends Schema = undefined>(
    config: LoadedPagesConfig<State, Item, Context, Reply>,
  ): LoadedPages<State>;
  /**
   * Shows a list one page at a time. Register it in a module's `components`.
   *
   * @param config - How to show a page, and how many items it has.
   * @returns The definition. Call it with a list in a handler and return the result.
   *
   * @example
   * ```ts
   * const results = pages({
   *   id: "results",
   *   render: (games: Game[]) => games.map((game) => game.name).join("\n"),
   * });
   *
   * // In a handler:
   * return results(await searchGames(options.search));
   * ```
   */
  <Item>(config: ListPagesConfig<Item, Context, Reply>): ListPages<Item>;
}
