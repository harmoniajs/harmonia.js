import type {
  InteractionReplyOptions,
  MessageComponentInteraction,
  ModalMessageModalSubmitInteraction,
} from "discord.js";
import type { BotContext } from "./bot.js";

export {
  button,
  channelSelect,
  mentionableSelect,
  modal,
  roleSelect,
  stringSelect,
  userSelect,
} from "./components.js";
export { command, messageCommand, userCommand } from "./commands.js";
export { event } from "./events.js";
export { field } from "./fields.js";
export { allow, deny, guard, Guard } from "./guards.js";
export { Harmonia } from "./harmonia.js";
export { defineModule } from "./modules.js";
export { option } from "./options.js";
export { pages, type PagesContext } from "./pages.js";
export { ephemeral } from "./responses.js";
export { task } from "./tasks.js";
export type { Api } from "./api.js";
export type { AnyMessage, ThreadOptions } from "./bot-actions.js";
export type { Bot, BotContext } from "./bot.js";
export type { ButtonOptions, ComponentLifetime, ComponentOwner } from "./component-settings.js";
export type {
  AnyComponentDefinition,
  ButtonDefinition,
  ChannelSelectDefinition,
  MentionableSelectDefinition,
  ModalDefinition,
  RoleSelectDefinition,
  StringSelectDefinition,
  UserSelectDefinition,
} from "./components.js";
export type {
  Availability,
  CommandSettings,
  CommandTranslation,
  InstallationContext,
  InteractionContext,
  OptionTranslation,
  PermissionName,
  Translation,
  Translations,
} from "./command-settings.js";
export type {
  AnyCommandDefinition,
  AutocompleteChoice,
  AutocompleteContext,
  MessageCommandDefinition,
  SlashCommandContext,
  SlashCommandDefinition,
  UserCommandDefinition,
} from "./commands.js";
export type {
  BaseFieldConfig,
  ChannelFieldConfig,
  CheckboxFieldConfig,
  ColorFieldConfig,
  FieldChoice,
  FieldChoices,
  FieldDescriptor,
  FieldLimits,
  FieldMap,
  FileFieldConfig,
  InferFields,
  SelectFieldConfig,
  TextFieldConfig,
} from "./fields.js";
export type { EventContext, EventDefinition, EventType } from "./events.js";
export type { AnyGuard, GuardContext, GuardExtensions } from "./guards.js";
export type { CooldownScope, CooldownSettings } from "./cooldown.js";
export type { Duration } from "./duration.js";
export type { HandlerContext } from "./handler-context.js";
export type { HarmoniaConfig } from "./harmonia.js";
export type { ErrorLog, Log, Logger, LoggerFactory } from "./logger.js";
export type {
  Cooldown,
  CooldownContext,
  CooldownReply,
  Messages,
  RefusalContext,
  RefusalReply,
} from "./messages.js";
export type { ModalForm } from "./modal-form.js";
export type {
  HarmoniaModule,
  InteractionErrorContext,
  InteractionErrorHandler,
  ModuleCleanup,
  ModuleSetupContext,
} from "./modules.js";
export type {
  BaseOptionConfig,
  ChannelOptionConfig,
  NumericOptionConfig,
  OptionDescriptor,
  OptionValues,
  PartialOptionValues,
  StringOptionConfig,
} from "./options.js";
export type {
  JumpForm,
  LoadedPage,
  PageControls,
  PageRequest,
  PagesDefinition,
  PagesOptions,
  PagesResponse,
} from "./page-settings.js";
export type { Rest, RestFile, RestOptions } from "./rest.js";
export type {
  CommandResponse,
  ComponentResponse,
  ResponseValue,
  SentResponse,
  WrappedResponse,
} from "./responses.js";
export type { SchemaInput, SchemaOutput, StandardSchemaV1 } from "./schema.js";
export type { MessageTarget, SentMessage } from "./sent-message.js";
export type { StateStore, AtomicStateStore } from "./store.js";
export type { TaskOptions, TaskTime } from "./task-settings.js";
export type { AnyTaskDefinition, TaskConfig, TaskContext, TaskDefinition } from "./tasks.js";
export { createViewResponse } from "./integrations.js";
export type {
  AllowedMentions,
  Integration,
  IntegrationContext,
  IntegrationRuntime,
  MountedView,
  ViewDefinition,
  ViewInstance,
  ViewResponse,
  ViewMessage,
  ViewMount,
  ViewMountOptions,
  ViewClick,
  ViewTarget,
  BoundMount,
  ViewHandle,
  viewHandle,
} from "./integrations.js";

declare module "./integrations.js" {
  interface Runtimes {
    gateway: {
      interaction: MessageComponentInteraction;
      submission: ModalMessageModalSubmitInteraction;
      context: BotContext;
      files: InteractionReplyOptions["files"];
    };
  }
}
