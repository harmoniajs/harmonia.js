import type { LocaleString } from "discord-api-types/v10";
import type { CommandTranslation, Translations } from "./command-settings.js";

/** Texts by key. Groups can have groups in them. */
export interface TextGroup {
  readonly [key: string]: string | TextGroup;
}

type PluralForm = "zero" | "one" | "two" | "few" | "many";

/**
 * A text that depends on `count`. Languages have different forms, such as `one` in English and
 * `few` in Polish. `other` is for every number that doesn't have its own.
 */
export type PluralText = { readonly [Form in PluralForm]?: string } & { readonly other: string };

/** A command, subcommand or group in another language. */
export interface CommandTexts extends CommandTranslation {
  /** The subcommands and groups, by name. */
  readonly commands?: { readonly [name: string]: CommandTexts };
  /** The command's `modal`. */
  readonly modal?: ModalTexts;
}

/** An item to pick from, in another language. */
export interface ItemTexts {
  readonly label?: string;
  readonly description?: string;
}

/** A modal field in another language. */
export interface FieldTexts extends ItemTexts {
  readonly placeholder?: string;
  readonly value?: string;
  /** The items to pick from, by value. If only the label is translated, it can be a string. */
  readonly options?: { readonly [value: string]: string | ItemTexts };
}

/** A modal in another language. */
export interface ModalTexts {
  readonly title?: string;
  readonly content?: string;
  /** The fields, by key. If only the label is translated, it can be a string. */
  readonly fields?: { readonly [key: string]: string | FieldTexts };
}

/** Texts that replace the ones in the code. Users see the original for any you leave out. */
export interface AppTexts {
  /** The app's commands, by name. */
  readonly commands?: { readonly [name: string]: CommandTexts };
  /** The app's modals, by ID. A button's `modal` has the ID of the button. */
  readonly modals?: { readonly [id: string]: ModalTexts };
}

/** What a locale file has: texts for `t()`, and translations of the app's commands and modals. */
export type LocaleTexts = AppTexts & TextGroup;

/** Every locale file, and the one that has every text. */
export interface LocaleFiles {
  readonly fallback: LocaleString;
  readonly locales: Translations<LocaleTexts>;
}

/** Whether it's one text with plural forms, instead of a group of texts. */
type IsPlural<Text> = Text extends PluralText
  ? [Exclude<keyof Text, PluralForm | "other">] extends [never]
    ? true
    : false
  : false;

type IsText<Text> = Text extends string ? true : IsPlural<Text>;

/** Every text in a group with its full key, such as `["shop.bought", "You bought {item}."]`. */
type Entries<Group, Path extends string = ""> = {
  [Key in keyof Group & string]: IsText<Group[Key]> extends true
    ? [`${Path}${Key}`, Group[Key]]
    : Entries<Group[Key], `${Path}${Key}.`>;
}[keyof Group & string];

/** The texts of a locale file that `t()` can use, by their full key. */
export type TextsByKey<File> = {
  readonly [Entry in Entries<Omit<File, keyof AppTexts>> as Entry extends [infer Key, unknown]
    ? Key & string
    : never]: Entry extends [string, infer Text] ? Text : never;
};

/** The names in a text's placeholders. A JSON file's texts could have any. */
type Names<Text> = string extends Text
  ? string
  : Text extends `${string}{${infer Name}}${infer Rest}`
    ? (Name extends "" | `${string} ${string}` ? never : Name) | Names<Rest>
    : never;

/** The values that a text uses. Plural forms are picked by `count`. */
type Uses<Text> = Text extends string ? Names<Text> : Names<Text[keyof Text]> | "count";

type Value = string | number;

/** What `t()` takes after a text's key. */
export type TextValues<Text> = [Uses<Text>] extends [never]
  ? []
  : string extends Uses<Text>
    ? Text extends string
      ? [values?: Readonly<Record<string, Value>>]
      : [values: Readonly<Record<string, Value>> & { readonly count: number }]
    : [
        values: {
          readonly [Name in Uses<Text>]: Text extends string
            ? Value
            : Name extends "count"
              ? number
              : Value;
        },
      ];

/** The same texts in another language. Plural forms can differ. */
type SameTexts<Group> = {
  readonly [Key in keyof Group]: IsText<Group[Key]> extends true
    ? string | PluralText
    : SameTexts<Group[Key]>;
};

/** A locale file with the same texts as the original. */
export type TranslationOf<Original> = AppTexts & SameTexts<Omit<Original, keyof AppTexts>>;

/** The text, or what's wrong if it uses something that the original doesn't. */
type CheckedText<Original, Text, Extra = Exclude<Uses<Text>, Uses<Original>>> = [Extra] extends [
  never,
]
  ? Text
  : string extends Extra
    ? Text
    : `The original has no {${Extra & string}}`;

type CheckedGroup<Original, Group, Skipped = never> = {
  readonly [Key in keyof Group]: Key extends Skipped
    ? Group[Key]
    : Key extends keyof Original
      ? IsText<Group[Key]> extends true
        ? CheckedText<Original[Key], Group[Key]>
        : CheckedGroup<Original[Key], Group[Key]>
      : `The original has no "${Key & string}"`;
};

/** A translation, with an explanation in place of everything that doesn't match the original. */
export type Checked<Original, File> = CheckedGroup<Original, File, keyof AppTexts>;
