import type { LocaleString } from "discord-api-types/v10";
import { checkFiles, filesFor, own } from "./internal/locale-files.js";
import { isPrimitive } from "./internal/values.js";
import type {
  Checked,
  LocaleFiles,
  LocaleTexts,
  PluralText,
  TextGroup,
  TextsByKey,
  TextValues,
  TranslationOf,
} from "./locale-texts.js";

export type {
  AppTexts,
  CommandTexts,
  FieldTexts,
  ItemTexts,
  LocaleFiles,
  LocaleTexts,
  ModalTexts,
  PluralText,
  TextGroup,
} from "./locale-texts.js";

/**
 * An app's translations. Create them with {@link defineI18n}.
 *
 * @typeParam Texts - The fallback's texts, by key.
 */
export interface I18n<Texts> extends LocaleFiles {
  /**
   * Finds a text in someone's language.
   *
   * @param locale - The language, such as `interaction.locale` for the user's or
   * `interaction.guildLocale` for the server's. Without one, it's the fallback.
   * @param key - The text's key, such as `shop.bought` for `bought` in the group `shop`.
   * @param values - What to put in the text's placeholders. Plural forms are picked by `count`.
   * @returns The text, from the fallback if the language doesn't have it.
   * @throws Error if a placeholder has no value.
   *
   * @example
   * ```ts
   * t(interaction.locale, "shop.bought", { count: 3 });
   * ```
   */
  readonly t: <Key extends string>(
    locale: string | null | undefined,
    // With `Key extends keyof Texts`, the error for a wrong key would be about its values.
    key: Key extends keyof Texts ? Key : keyof Texts & string,
    ...values: Key extends keyof Texts ? TextValues<Texts[Key]> : any[]
  ) => string;
}

/** Options for {@link defineI18n}. */
export interface I18nConfig<Fallback extends LocaleString, Locales> {
  /** The locale of the texts in your code. Its file has every text, and the others can miss some. */
  readonly fallback: Fallback;
  /** The locale files, by Discord's name for the language, such as `de` or `pt-BR`. */
  readonly locales: Locales & {
    readonly [Unknown in Exclude<keyof Locales, LocaleString>]: never;
  };
}

/**
 * Puts an app's locale files together. Pass the result to the app as `i18n` to translate its
 * commands and modals, and use `t()` for everything else.
 *
 * @param config - The locale files, from JSON or {@link defineLocale}.
 * @returns The translations.
 * @throws Error if a file has a text or placeholder that the fallback doesn't.
 *
 * @example
 * ```ts
 * import de from "./locales/de.json";
 * import en from "./locales/en.json";
 *
 * export const i18n = defineI18n({
 *   fallback: "en-US",
 *   locales: { "en-US": en, de },
 * });
 *
 * export const { t } = i18n;
 * ```
 */
export function defineI18n<
  const Fallback extends LocaleString,
  Locales extends { readonly [Locale in LocaleString]?: LocaleTexts } & {
    readonly [Locale in Fallback]: LocaleTexts;
  },
>({ fallback, locales }: I18nConfig<Fallback, Locales>): I18n<TextsByKey<Locales[Fallback]>> {
  const files: LocaleFiles = { fallback, locales };
  const original = replies(locales[fallback]);
  checkFiles(files, fallback, (texts) => mismatches(replies(texts), original));

  return {
    ...files,
    t(locale, key, ...[values]) {
      for (const [language, texts] of filesFor(files, locale)) {
        const text = find(texts, key);
        if (text !== undefined) return fill(text, language, key, values);
      }
      throw new Error(`There's no text called "${key}" in ${fallback}`);
    },
  };
}

/**
 * Defines a locale file in TypeScript, which checks placeholders as well as keys.
 *
 * @param texts - The texts.
 * @returns The same texts.
 *
 * @example
 * ```ts
 * // locales/en.ts
 * export default defineLocale({
 *   shop: { soldOut: "We only have {stock} left." },
 * });
 * ```
 */
export function defineLocale<const Texts extends LocaleTexts>(texts: Texts): Texts;
/**
 * Defines a translation of another locale file. If it doesn't match, that's a type error.
 *
 * @param original - The file that this one translates.
 * @param texts - The same texts in another language, and translations of commands and modals.
 * @returns The translated texts.
 *
 * @example
 * ```ts
 * // locales/de.ts
 * import en from "./en";
 *
 * export default defineLocale(en, {
 *   shop: { soldOut: "Wir haben nur noch {stock}." },
 *   commands: { buy: { name: "kaufen", description: "Etwas kaufen" } },
 * });
 * ```
 */
export function defineLocale<
  Original extends LocaleTexts,
  const Texts extends TranslationOf<Original>,
>(
  original: Original,
  texts: Texts extends Checked<Original, Texts> ? Texts : Checked<Original, Texts>,
): Texts;
export function defineLocale(first: LocaleTexts, second = first): LocaleTexts {
  return second;
}

const pluralForms = new Set(["zero", "one", "two", "few", "many", "other"]);

type Text = string | PluralText;

function isText(text: Text | TextGroup): text is Text {
  if (isPrimitive(text, "string")) return true;
  return (
    isPrimitive(text.other, "string") && Object.keys(text).every((key) => pluralForms.has(key))
  );
}

/** The texts of a file that `t()` can use. */
function replies({ commands: _commands, modals: _modals, ...texts }: LocaleTexts): TextGroup {
  return texts;
}

const placeholder = /\{([^{}\s]+)\}/g;

/** The names of the values that a text uses. */
function uses(text: Text): Set<string> {
  const isString = isPrimitive(text, "string");
  const forms = isString ? [text] : Object.values(text);
  const names = forms.flatMap((form) =>
    Array.from(form.matchAll(placeholder), ([, name]) => name!),
  );
  return new Set(isString ? names : ["count", ...names]);
}

/** Finds everything in a file that the original doesn't have. */
function* mismatches(texts: TextGroup, original: TextGroup, path = ""): Generator<string> {
  for (const [name, text] of Object.entries(texts)) {
    const key = path + name;
    const source = own(original, name);
    if (source === undefined) yield `there's no "${key}"`;
    else if (isText(text) && isText(source)) {
      const extra = uses(text).difference(uses(source));
      for (const value of extra) yield `"${key}" can't use {${value}}`;
    } else if (!isText(text) && !isText(source)) yield* mismatches(text, source, `${key}.`);
    else yield `"${key}" should be a ${isText(source) ? "text" : "group"}`;
  }
}

function find(texts: TextGroup, key: string): Text | undefined {
  let found: string | TextGroup | undefined = texts;
  for (const name of key.split("."))
    found = isPrimitive(found, "string") ? undefined : own(found, name);
  return found !== undefined && isText(found) ? found : undefined;
}

/** Picks the plural form and fills in the placeholders. */
function fill(
  text: Text,
  locale: LocaleString,
  key: string,
  values: Readonly<Record<string, string | number>> = {},
) {
  const form = isPrimitive(text, "string")
    ? text
    : (text[new Intl.PluralRules(locale).select(Number(values.count))] ?? text.other);
  return form.replace(placeholder, (_, name: string) => {
    const value = own(values, name);
    if (value === undefined) throw new Error(`The text "${key}" needs a value for {${name}}`);
    return String(value);
  });
}
