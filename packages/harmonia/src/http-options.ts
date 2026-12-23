import type {
  APIApplicationCommandInteractionDataBasicOption,
  APIAttachment,
  APIInteractionDataResolved,
  APIInteractionDataResolvedChannel,
  APIRole,
  APIUser,
} from "discord-api-types/v10";
import {
  createOptionFactory,
  type OptionDescriptor,
  type OptionFactory,
} from "./option-descriptor.js";

/** A slash command's options as Discord sent them. */
export interface HttpOptionSource {
  /** The filled-in options, without subcommands around them. */
  readonly options: readonly APIApplicationCommandInteractionDataBasicOption[];
  /** The payloads of users, roles, channels and attachments, by ID. */
  readonly resolved?: APIInteractionDataResolved;
}

/** Discord's payloads for options that it sends as IDs. */
export interface HttpOptionValues {
  user: APIUser;
  role: APIRole;
  channel: APIInteractionDataResolvedChannel;
  mentionable: APIUser | APIRole;
  attachment: APIAttachment;
}

/** A command's options by handler key. */
export type HttpOptionMap = Record<string, OptionDescriptor<any, HttpOptionSource>>;

// Discord checks an option's type before it sends the interaction.
function value<Value>({ options }: HttpOptionSource, name: string) {
  return options.find((option) => option.name === name)?.value as Value | undefined;
}

function resolve<Value>(
  source: HttpOptionSource,
  name: string,
  find: (resolved: APIInteractionDataResolved, id: string) => Value | undefined,
) {
  const id = value<string>(source, name);
  if (id === undefined) return undefined;
  const found = find(source.resolved ?? {}, id);
  if (found === undefined) throw new Error(`Discord did not resolve ${name} ${id}`);
  return found;
}

/**
 * Defines slash command options. They're required unless you call `.optional()` or `.default()`.
 * Users, roles, channels and attachments are Discord's payloads.
 *
 * @example
 * ```ts
 * options: {
 *   query: option.string("What to search for", { maxLength: 100 }),
 *   limit: option.integer("How many results", { minValue: 1 }).default(10),
 * }
 * ```
 */
export const option: OptionFactory<HttpOptionSource, HttpOptionValues> = createOptionFactory<
  HttpOptionSource,
  HttpOptionValues
>({
  string: value,
  integer: value,
  number: value,
  boolean: value,
  user: (source, name) => resolve(source, name, ({ users }, id) => users?.[id]),
  role: (source, name) => resolve(source, name, ({ roles }, id) => roles?.[id]),
  channel: (source, name) => resolve(source, name, ({ channels }, id) => channels?.[id]),
  mentionable: (source, name) =>
    resolve(source, name, ({ users, roles }, id) => users?.[id] ?? roles?.[id]),
  attachment: (source, name) => resolve(source, name, ({ attachments }, id) => attachments?.[id]),
});
