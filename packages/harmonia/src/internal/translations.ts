import type { CommandTranslation, Translations } from "../command-settings.js";
import type { ModalContent } from "../component-settings.js";
import type { FieldDescriptor } from "../field-descriptor.js";
import type { AppTexts, CommandTexts, LocaleFiles, ModalTexts } from "../locale-texts.js";
import type { OptionDescriptor } from "../option-descriptor.js";
import { checkFiles, filesFor, own, related } from "./locale-files.js";
import { translate } from "./serialize-command.js";
import { isObject } from "./values.js";

interface Command {
  readonly name: string;
  /** Missing for a command in the Apps menu. */
  readonly description?: string;
  readonly options?: Readonly<Record<string, OptionDescriptor<any, any>>>;
  readonly commands?: readonly Command[];
  readonly groups?: readonly Command[];
  readonly modal?: Form;
  readonly translations?: Translations<CommandTranslation>;
}

interface Form extends ModalContent {
  readonly fields: Readonly<Record<string, FieldDescriptor<any, any>>>;
}

interface Component {
  readonly id: string;
  /** Only a button can have one. */
  readonly modal?: Form;
}

type Modal = Component & Form;

/** What has texts to translate in a module of either runtime. */
interface Module {
  readonly commands?: readonly Command[];
  readonly components?: readonly Component[];
}

/** An app's texts as they are in the code, in the format of a locale file. */
function appTexts(modules: readonly Module[]): Required<AppTexts> {
  const commands: Record<string, CommandTexts> = {};
  for (const command of modules.flatMap(({ commands = [] }) => commands)) {
    const { name } = command;
    // A slash command can have the same name as one in the Apps menu.
    commands[name] = { ...own(commands, name), ...commandTexts(command) };
  }
  const modals: Record<string, ModalTexts> = {};
  for (const component of modules.flatMap(({ components = [] }) => components)) {
    const modal = isModal(component) ? component : component.modal;
    if (modal) modals[component.id] = modalTexts(modal);
  }
  return { commands, modals };
}

export const isModal = (component: object): component is Modal => "fields" in component;

function commandTexts(command: Command): CommandTexts {
  const { name, description, options = {}, commands = [], groups = [] } = command;
  const modal = command.modal && { modal: modalTexts(command.modal) };
  if (description === undefined) return { name, ...modal };
  const children = [...commands, ...groups];
  return {
    name,
    description,
    options: mapValues(options, (option, key) => {
      const { name = key, description, choices = [] } = option.toJSON(key);
      const names = choices.map((choice) => [choice.value, choice.name]);
      return { name, description, choices: Object.fromEntries(names) };
    }),
    commands: Object.fromEntries(children.map((child) => [child.name, commandTexts(child)])),
    ...modal,
  };
}

function modalTexts({ title, content, fields }: Form): ModalTexts {
  return { title, content, fields: mapValues(fields, ({ data }) => fieldTexts(data)) };
}

function fieldTexts({ label, description, component }: FieldDescriptor<any, any>["data"]) {
  const { placeholder, value, options = [] } = component as FieldSettings;
  const items = options.map(({ label, description, value }) => [value, { label, description }]);
  return { label, description, placeholder, value, options: Object.fromEntries(items) };
}

/** The settings that have a text. Each kind of field only has some of them. */
interface FieldSettings {
  readonly placeholder?: string;
  readonly value?: string;
  readonly options?: readonly { label: string; value: string; description?: string }[];
}

/**
 * Checks that an app has everything that its locale files translate.
 *
 * @throws Error if it doesn't, such as after a command was renamed.
 */
export function checkTranslations(files: LocaleFiles, modules: readonly Module[]): void {
  const original = appTexts(modules);
  checkFiles(files, "the app", ({ commands = {}, modals = {} }) =>
    unknownTexts({ commands, modals }, original),
  );
}

function* unknownTexts(texts: object, original: object, path = ""): Generator<string> {
  for (const [name, text] of Object.entries(texts)) {
    const key = path + name;
    const source = own(original as Record<string, unknown>, name);
    if (source === undefined) yield `there's no "${key}"`;
    else if (isObject(text) && isObject(source)) yield* unknownTexts(text, source, `${key}.`);
    else if (isObject(text)) yield `"${key}" should be a text`;
    // Fields and items can be a string if only their label is translated.
    else if (isObject(source) && !("label" in source)) yield `"${key}" should be a group`;
  }
}

/** Leaves out what isn't in some modules, since a test doesn't have to use all of the app's. */
export function onlyFor(modules: readonly Module[], { fallback, locales }: LocaleFiles) {
  const used = appTexts(modules);
  const keep = <Text>(texts: Readonly<Record<string, Text>> = {}, known: object) =>
    Object.fromEntries(Object.entries(texts).filter(([name]) => Object.hasOwn(known, name)));
  const files = mapValues(locales, ({ commands, modals, ...texts }) => ({
    ...texts,
    commands: keep(commands, used.commands),
    modals: keep(modals, used.modals),
  }));
  return { fallback, locales: files };
}

/** Adds a command's translations from the locale files. Its own `translations` go first. */
export function translateCommand<Definition extends Command>(
  command: Definition,
  files: LocaleFiles | undefined,
): Definition {
  if (!files) return command;
  const { fallback, locales } = files;
  const texts = translate(locales, ({ commands }) => own(commands, command.name));
  const other = related[fallback];
  if (!other || !texts?.[other]) return addTranslations(command, texts);
  // If only British English is translated, Discord shows it to Americans as well, and vice versa.
  return addTranslations(command, { [fallback]: commandTexts(command), ...texts });
}

function addTranslations<Definition extends Command>(
  command: Definition,
  texts: Translations<CommandTexts> | undefined,
): Definition {
  const add = (child: Command) =>
    addTranslations(
      child,
      translate(texts, ({ commands }) => own(commands, child.name)),
    );
  return {
    ...command,
    translations: { ...texts, ...command.translations },
    commands: command.commands?.map(add),
    groups: command.groups?.map(add),
  };
}

/**
 * Finds a modal's texts in someone's language, if it's translated.
 *
 * @param read - Finds them in one of the files.
 */
function findModal(
  files: LocaleFiles | undefined,
  locale: string | null | undefined,
  read: (file: AppTexts) => ModalTexts | undefined,
) {
  if (!files) return undefined;
  const found = filesFor(files, locale).map(([, file]) => read(file));
  return found.find((texts) => texts !== undefined);
}

/** Finds the texts of a component that's a modal or has one. */
export const findComponentModal = (
  files: LocaleFiles | undefined,
  locale: string | null | undefined,
  id: string,
) => findModal(files, locale, ({ modals }) => own(modals, id));

/** Finds the texts of a command's modal. A subcommand has several names. */
export const findCommandModal = (
  files: LocaleFiles | undefined,
  locale: string | null | undefined,
  names: readonly string[],
) =>
  findModal(files, locale, (file) => {
    const command = names.reduce<CommandTexts | undefined>(
      (texts, name) => own(texts?.commands, name),
      file,
    );
    return command?.modal;
  });

function mapValues<Value, Result>(
  values: { readonly [name: string]: Value },
  map: (value: Value, name: string) => Result,
): Record<string, Result> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, map(value, name)]),
  );
}
