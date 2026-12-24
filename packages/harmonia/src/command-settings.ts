import type { LocaleString, PermissionFlagsBits } from "discord-api-types/v10";

/** The name of a Discord permission, such as `BanMembers`. */
export type PermissionName = keyof typeof PermissionFlagsBits;

/** Texts by language, such as `de` or `pt-BR`. */
export type Translations<Text> = { readonly [Language in LocaleString]?: Text };

/** A name and description in another language. Discord shows the original for any you leave out. */
export interface Translation {
  readonly name?: string;
  readonly description?: string;
}

/** An option in another language. */
export interface OptionTranslation extends Translation {
  /** The names of the option's choices, by their value. */
  readonly choices?: Readonly<Record<string, string>>;
}

/** A slash command or subcommand in another language. */
export interface CommandTranslation<Options = Record<string, unknown>> extends Translation {
  /** The command's options, by handler key. */
  readonly options?: { readonly [Key in keyof Options]?: OptionTranslation };
}

/** Where an app is installed: in a server or on a user's account. */
export type InstallationContext = "guild" | "user";

/** Where a command runs: in a server, in a DM with the bot, or in another DM. */
export type InteractionContext = "guild" | "botDM" | "privateChannel";

/** Where a command shows up. */
export interface Availability {
  /**
   * Where the app must be installed for the command to appear. Subcommands can't set this.
   *
   * @defaultValue The app's installation settings in the developer portal.
   */
  readonly install?: InstallationContext | readonly InstallationContext[];
  /**
   * Where the command can be used. Subcommands can't set this.
   *
   * @defaultValue Everywhere if `install` includes `"user"`, otherwise Discord's default.
   */
  readonly contexts?: readonly InteractionContext[];
}

/** Settings that every command accepts, and that Discord checks. */
export interface CommandSettings extends Availability {
  /**
   * The permissions a member needs to see and use the command, such as `["BanMembers"]`. With `[]`,
   * only admins can. A server's admins can change this, and it doesn't apply in DMs. Subcommands
   * can't set it.
   *
   * @defaultValue Everyone can use the command.
   */
  readonly permissions?: readonly PermissionName[];
  /**
   * Marks the command as age-restricted. Subcommands can't set this.
   *
   * @defaultValue false
   */
  readonly nsfw?: boolean;
  /** The name in other languages, such as `{ de: { name: "Zitieren" } }`. */
  readonly translations?: Translations<Pick<Translation, "name">>;
}
