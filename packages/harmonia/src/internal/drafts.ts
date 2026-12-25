import type {
  ComponentLifetime,
  ComponentOwner,
  ComponentOwnership,
} from "../component-settings.js";
import type { LocaleFiles, ModalTexts } from "../locale-texts.js";
import type { StandardSchemaV1 } from "../schema.js";
import type { StateStore } from "../store.js";
import { componentId, createComponent, newToken } from "./component-state.js";
import { findComponentModal, isModal } from "./translations.js";
import { isObject } from "./values.js";

const details = Symbol("harmonia.draft");

interface Definition {
  readonly id: string;
  readonly state?: StandardSchemaV1;
  readonly lifetime?: ComponentLifetime;
}

/** What a definition is called with, once its types no longer matter. */
type Options = ComponentOwner & { readonly state?: unknown };

/** Creates a component in Discord's format. Only a modal has texts to translate. */
type Build = (customId: string, options: any, texts?: ModalTexts) => object;

/** A component that isn't saved yet. It's in Discord's format, but its ID is empty. */
export interface Draft {
  readonly [details]: {
    readonly definition: Definition;
    readonly options: Options;
    readonly build: Build;
  };
  toJSON(): object;
}

/** What saving a component needs. */
export interface DraftContext {
  /** The components that the app has registered. */
  readonly components: ReadonlyMap<string, { readonly definition: object }>;
  store(): StateStore;
  readonly i18n?: LocaleFiles;
  /** Who can use a component that doesn't say so itself. Without this, it has to. */
  readonly owner?: ComponentOwnership;
  /** The language of a modal. */
  readonly locale?: string | null;
}

export const everyone: ComponentOwnership = { shared: true };

/** Whether a builder is being read. It asks what's inside for JSON, but that isn't sent yet. */
let reading = false;

/**
 * Turns a component's settings into a function that creates it.
 *
 * @param serialize - Finishes a component that something else than Harmonia sends.
 */
export function defineComponent<Settings extends Definition>(
  settings: Settings,
  build: Build,
  serialize: (draft: Draft, definition: Settings) => object,
): any {
  const definition = callable((options: Options = {}) => {
    return {
      ...build("", options),
      [details]: { definition, options, build },
      toJSON(this: Draft) {
        return reading ? this : serialize(this, definition);
      },
    };
  }, settings);
  return definition;
}

/** Gives a function the properties of a definition, even ones that functions have, like `name`. */
export function callable<Call extends Function, Settings extends object>(
  call: Call,
  settings: Settings,
): Call & Settings {
  return Object.defineProperties(call, Object.getOwnPropertyDescriptors(settings)) as Call &
    Settings;
}

/** Gives a component its ID. It works once `save()` is done. */
export function finishDraft(
  { [details]: draft, toJSON: _toJSON, ...component }: Draft,
  { components, store, i18n, owner, locale }: DraftContext,
) {
  const { definition, options, build } = draft;
  const { id } = definition;
  if (components.get(id)?.definition !== definition)
    throw new Error(`Register ${id} in \`components\` before using it`);
  const { ownerId, shared = false, state } = options;
  const isForm = isModal(definition);
  // Nobody but the user who opened a modal ever sees it.
  const standard = owner ?? (isForm ? everyone : undefined);
  const access = ownerId || shared ? { ownerId, shared } : standard;
  if (!access)
    throw new Error(
      `Say who can use ${id} with \`ownerId\` or \`shared: true\` to send it yourself`,
    );

  const token = newToken();
  const customId = componentId(token);
  const texts = isForm ? findComponentModal(i18n, locale, id) : undefined;
  return {
    component: {
      ...component,
      ...(texts && build(customId, options, texts)),
      custom_id: customId,
    },
    save: () => createComponent(store(), definition, state, access, token),
  };
}

/** Where components can be: in others, in a private reply, or in the post that `api` creates. */
const places = ["components", "accessory", "data", "reply", "message"];

/** Saves the components in a message or modal, and returns it with their IDs. */
export async function saveDrafts<Message>(
  message: Message,
  context: DraftContext,
): Promise<Message> {
  const saves: (() => Promise<unknown>)[] = [];
  const finished = fill(message);
  if (!saves.length) return message;
  await Promise.all(saves.map((save) => save()));
  return finished;

  function fill(value: any): any {
    if (Array.isArray(value)) return value.map(inside);
    if (!isObject(value)) return value;
    if (isDraft(value)) {
      const { component, save } = finishDraft(value, context);
      saves.push(save);
      return component;
    }
    const filled = Object.entries(value)
      .filter(([key]) => places.includes(key))
      .map(([key, item]) => [key, inside(item)]);
    return { ...value, ...Object.fromEntries(filled) };
  }

  function inside(item: unknown) {
    return fill(read(item));
  }
}

const isDraft = (value: object): value is Draft => details in value;

/** Reads what's in one of Discord.js's builders. */
function read(item: unknown) {
  if (!isObject(item) || isDraft(item) || !("toJSON" in item)) return item;
  reading = true;
  try {
    return (item as { toJSON(): unknown }).toJSON();
  } finally {
    reading = false;
  }
}
