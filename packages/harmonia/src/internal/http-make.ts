import type { ComponentOwnership } from "../component-settings.js";
import type { HttpComponent } from "../http-components.js";
import type { LocaleFiles } from "../locale-texts.js";
import type { StateStore } from "../store.js";
import { mintComponent } from "./component-state.js";
import { findModal } from "./translations.js";

interface MakeContext {
  components: ReadonlyMap<string, { definition: HttpComponent }>;
  state(): StateStore;
  /** Who can use a component if its options don't say so. Without this, they have to. */
  owner?: ComponentOwnership;
  i18n?: LocaleFiles;
  /** The language of a modal. */
  locale?: string;
}

interface MakeOptions {
  ownerId?: string;
  shared?: boolean;
  state?: unknown;
}

/** Creates `make()`, which is `open()` too. */
export function createMake({
  components,
  state,
  owner = { shared: false },
  i18n,
  locale,
}: MakeContext) {
  return async <Options extends object, Data>(
    definition: HttpComponent<Options, Data>,
    options = {} as Options,
  ) => {
    if (components.get(definition.id)?.definition !== definition)
      throw new Error(`Register ${definition.id} in \`components\` before using it`);
    const { state: input, ownerId, shared = owner.shared && !ownerId }: MakeOptions = options;
    const access = { shared, ownerId: shared ? undefined : (ownerId ?? owner.ownerId) };
    const customId = await mintComponent(state(), definition, input, access);
    return definition.build(customId, options, findModal(i18n, definition.id, locale));
  };
}
