// Generated from @discordjs/core 2.8.0 by tools/discord-api.ts, so don't edit it. The types and
// their docs are from there, under the Apache License 2.0: licenses/discordjs-core.txt
import type {
  APIActivityInstance,
  APIApplication,
  APIApplicationCommand,
  APIApplicationEmoji,
  APIApplicationRoleConnection,
  APIAuditLog,
  APIAutoModerationRule,
  APIBan,
  APIChannel,
  APIDMChannel,
  APIEmoji,
  APIEntitlement,
  APIExtendedInvite,
  APIFollowedChannel,
  APIGatewayBotInfo,
  APIGatewayInfo,
  APIGuild,
  APIGuildApplicationCommandPermissions,
  APIGuildMember,
  APIGuildOnboarding,
  APIGuildPreview,
  APIGuildScheduledEvent,
  APIGuildWelcomeScreen,
  APIGuildWidget,
  APIGuildWidgetSettings,
  APIIncidentsData,
  APIInvite,
  APIMessage,
  APIRole,
  APISoundboardSound,
  APIStageInstance,
  APISticker,
  APIStickerPack,
  APISubscription,
  APITemplate,
  APIThreadList,
  APIUser,
  APIVoiceState,
  APIWebhook,
  GuildWidgetStyle,
  Locale,
  RESTDeleteAPIWebhookWithTokenMessageQuery,
  RESTGetAPIApplicationCommandsQuery,
  RESTGetAPIApplicationCommandsResult,
  RESTGetAPIApplicationEmojisResult,
  RESTGetAPIApplicationGuildCommandResult,
  RESTGetAPIApplicationGuildCommandsQuery,
  RESTGetAPIApplicationGuildCommandsResult,
  RESTGetAPIApplicationRoleConnectionMetadataResult,
  RESTGetAPIAuditLogQuery,
  RESTGetAPIAutoModerationRulesResult,
  RESTGetAPIChannelInvitesResult,
  RESTGetAPIChannelMessageReactionUsersQuery,
  RESTGetAPIChannelMessageReactionUsersResult,
  RESTGetAPIChannelMessagesQuery,
  RESTGetAPIChannelMessagesResult,
  RESTGetAPIChannelPinsResult,
  RESTGetAPIChannelThreadMemberQuery,
  RESTGetAPIChannelThreadMemberResult,
  RESTGetAPIChannelThreadMembersResult,
  RESTGetAPIChannelThreadsArchivedQuery,
  RESTGetAPIChannelUsersThreadsArchivedResult,
  RESTGetAPIChannelWebhooksResult,
  RESTGetAPICurrentUserConnectionsResult,
  RESTGetAPICurrentUserGuildsQuery,
  RESTGetAPICurrentUserGuildsResult,
  RESTGetAPIEntitlementsQuery,
  RESTGetAPIEntitlementsResult,
  RESTGetAPIGuildApplicationCommandsPermissionsResult,
  RESTGetAPIGuildBansQuery,
  RESTGetAPIGuildBansResult,
  RESTGetAPIGuildChannelsResult,
  RESTGetAPIGuildEmojisResult,
  RESTGetAPIGuildIntegrationsResult,
  RESTGetAPIGuildInvitesResult,
  RESTGetAPIGuildMembersQuery,
  RESTGetAPIGuildMembersResult,
  RESTGetAPIGuildMembersSearchQuery,
  RESTGetAPIGuildMembersSearchResult,
  RESTGetAPIGuildMessagesSearchQuery,
  RESTGetAPIGuildMessagesSearchResult,
  RESTGetAPIGuildPruneCountQuery,
  RESTGetAPIGuildPruneCountResult,
  RESTGetAPIGuildQuery,
  RESTGetAPIGuildResult,
  RESTGetAPIGuildRoleMemberCountsResult,
  RESTGetAPIGuildRolesResult,
  RESTGetAPIGuildScheduledEventQuery,
  RESTGetAPIGuildScheduledEventUsersQuery,
  RESTGetAPIGuildScheduledEventUsersResult,
  RESTGetAPIGuildScheduledEventsQuery,
  RESTGetAPIGuildScheduledEventsResult,
  RESTGetAPIGuildSoundboardSoundsResult,
  RESTGetAPIGuildStickersResult,
  RESTGetAPIGuildTemplatesResult,
  RESTGetAPIGuildVanityUrlResult,
  RESTGetAPIGuildVoiceRegionsResult,
  RESTGetAPIGuildWebhooksResult,
  RESTGetAPIInviteQuery,
  RESTGetAPIInviteTargetUsersJobStatusResult,
  RESTGetAPIOAuth2CurrentAuthorizationResult,
  RESTGetAPIPollAnswerVotersQuery,
  RESTGetAPIPollAnswerVotersResult,
  RESTGetAPISKUSubscriptionsQuery,
  RESTGetAPISKUSubscriptionsResult,
  RESTGetAPISKUsResult,
  RESTGetAPISoundboardDefaultSoundsResult,
  RESTGetAPIVoiceRegionsResult,
  RESTGetAPIWebhookWithTokenMessageQuery,
  RESTGetStickerPacksResult,
  RESTOAuth2AuthorizationQuery,
  RESTPatchAPIApplicationCommandJSONBody,
  RESTPatchAPIApplicationEmojiJSONBody,
  RESTPatchAPIApplicationGuildCommandJSONBody,
  RESTPatchAPIApplicationGuildCommandResult,
  RESTPatchAPIAutoModerationRuleJSONBody,
  RESTPatchAPIChannelJSONBody,
  RESTPatchAPIChannelMessageJSONBody,
  RESTPatchAPICurrentGuildMemberJSONBody,
  RESTPatchAPICurrentUserJSONBody,
  RESTPatchAPIGuildChannelPositionsJSONBody,
  RESTPatchAPIGuildEmojiJSONBody,
  RESTPatchAPIGuildJSONBody,
  RESTPatchAPIGuildMemberJSONBody,
  RESTPatchAPIGuildRoleJSONBody,
  RESTPatchAPIGuildRolePositionsJSONBody,
  RESTPatchAPIGuildRolePositionsResult,
  RESTPatchAPIGuildScheduledEventJSONBody,
  RESTPatchAPIGuildSoundboardSoundJSONBody,
  RESTPatchAPIGuildStickerJSONBody,
  RESTPatchAPIGuildTemplateJSONBody,
  RESTPatchAPIGuildVoiceStateCurrentMemberJSONBody,
  RESTPatchAPIGuildVoiceStateUserJSONBody,
  RESTPatchAPIGuildWelcomeScreenJSONBody,
  RESTPatchAPIGuildWidgetSettingsJSONBody,
  RESTPatchAPIStageInstanceJSONBody,
  RESTPatchAPIWebhookJSONBody,
  RESTPatchAPIWebhookWithTokenMessageJSONBody,
  RESTPatchAPIWebhookWithTokenMessageQuery,
  RESTPatchCurrentApplicationJSONBody,
  RESTPostAPIApplicationCommandsJSONBody,
  RESTPostAPIApplicationEmojiJSONBody,
  RESTPostAPIApplicationGuildCommandsJSONBody,
  RESTPostAPIApplicationGuildCommandsResult,
  RESTPostAPIAutoModerationRuleJSONBody,
  RESTPostAPIChannelInviteJSONBody,
  RESTPostAPIChannelMessageJSONBody,
  RESTPostAPIChannelThreadsJSONBody,
  RESTPostAPIChannelThreadsResult,
  RESTPostAPIChannelWebhookJSONBody,
  RESTPostAPIEntitlementJSONBody,
  RESTPostAPIGuildBulkBanJSONBody,
  RESTPostAPIGuildBulkBanResult,
  RESTPostAPIGuildChannelJSONBody,
  RESTPostAPIGuildEmojiJSONBody,
  RESTPostAPIGuildForumThreadsJSONBody,
  RESTPostAPIGuildPruneJSONBody,
  RESTPostAPIGuildPruneResult,
  RESTPostAPIGuildRoleJSONBody,
  RESTPostAPIGuildScheduledEventJSONBody,
  RESTPostAPIGuildSoundboardSoundJSONBody,
  RESTPostAPIGuildStickerFormDataBody,
  RESTPostAPIGuildTemplatesJSONBody,
  RESTPostAPISoundboardSendSoundJSONBody,
  RESTPostAPIStageInstanceJSONBody,
  RESTPostAPIWebhookWithTokenGitHubQuery,
  RESTPostAPIWebhookWithTokenJSONBody,
  RESTPostAPIWebhookWithTokenQuery,
  RESTPostAPIWebhookWithTokenSlackQuery,
  RESTPostAPIWebhookWithTokenWaitResult,
  RESTPostOAuth2AccessTokenResult,
  RESTPostOAuth2AccessTokenURLEncodedData,
  RESTPostOAuth2ClientCredentialsResult,
  RESTPostOAuth2ClientCredentialsURLEncodedData,
  RESTPostOAuth2RefreshTokenURLEncodedData,
  RESTPostOAuth2TokenRevocationQuery,
  RESTPutAPIApplicationCommandPermissionsJSONBody,
  RESTPutAPIApplicationCommandsJSONBody,
  RESTPutAPIApplicationCommandsResult,
  RESTPutAPIApplicationGuildCommandsJSONBody,
  RESTPutAPIApplicationGuildCommandsResult,
  RESTPutAPIApplicationRoleConnectionMetadataJSONBody,
  RESTPutAPIApplicationRoleConnectionMetadataResult,
  RESTPutAPIChannelPermissionJSONBody,
  RESTPutAPIChannelRecipientJSONBody,
  RESTPutAPICurrentUserApplicationRoleConnectionJSONBody,
  RESTPutAPIGuildBanJSONBody,
  RESTPutAPIGuildIncidentActionsJSONBody,
  RESTPutAPIGuildMemberJSONBody,
  RESTPutAPIGuildMemberResult,
  RESTPutAPIGuildOnboardingJSONBody,
  Snowflake,
} from "discord-api-types/v10";
import type { RestFile, RestOptions } from "../rest.js";

interface StartForumThreadOptions extends RESTPostAPIGuildForumThreadsJSONBody {
  message: RESTPostAPIGuildForumThreadsJSONBody["message"] & {
    files?: RestFile[];
  };
}

interface CreateMessageOptions extends RESTPostAPIChannelMessageJSONBody {
  files?: RestFile[];
}

interface EditMessageOptions extends RESTPatchAPIChannelMessageJSONBody {
  files?: RestFile[];
}

interface CreateInviteOptions extends RESTPostAPIChannelInviteJSONBody {
  /**
   * A CSV file with a single column of user ids for all the users able to accept this invite
   */
  targetUsersFile?: RestFile;
}

interface CreateStickerOptions extends Omit<RESTPostAPIGuildStickerFormDataBody, "file"> {
  file: RestFile;
}

type CreateWebhookMessageOptions = RESTPostAPIWebhookWithTokenJSONBody &
  RESTPostAPIWebhookWithTokenQuery & {
    files?: RestFile[];
  };

type EditWebhookMessageOptions = RESTPatchAPIWebhookWithTokenMessageJSONBody &
  RESTPatchAPIWebhookWithTokenMessageQuery & {
    files?: RestFile[];
    thread_id?: string;
  };

interface ApplicationCommandsApi {
  /**
   * Fetches all global commands for a application
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#get-global-application-commands}
   * @param applicationId - The application id to fetch commands for
   * @param query - The query options for fetching commands
   * @param options - The options for fetching commands
   */
  getGlobalCommands(
    applicationId: Snowflake,
    query?: RESTGetAPIApplicationCommandsQuery,
    options?: Pick<RestOptions, "signal"> & {
      locale?: Locale;
    },
  ): Promise<RESTGetAPIApplicationCommandsResult>;
  /**
   * Creates a new global command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#create-global-application-command}
   * @param applicationId - The application id to create the command for
   * @param body - The data for creating the command
   * @param options - The options for creating the command
   */
  createGlobalCommand(
    applicationId: Snowflake,
    body: RESTPostAPIApplicationCommandsJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationCommand>;
  /**
   * Fetches a global command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#get-global-application-command}
   * @param applicationId - The application id to fetch the command from
   * @param commandId - The command id to fetch
   * @param options - The options for fetching the command
   */
  getGlobalCommand(
    applicationId: Snowflake,
    commandId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationCommand>;
  /**
   * Edits a global command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#edit-global-application-command}
   * @param applicationId - The application id of the command
   * @param commandId - The id of the command to edit
   * @param body - The data for editing the command
   * @param options - The options for editing the command
   */
  editGlobalCommand(
    applicationId: Snowflake,
    commandId: Snowflake,
    body: RESTPatchAPIApplicationCommandJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationCommand>;
  /**
   * Deletes a global command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#delete-global-application-command}
   * @param applicationId - The application id of the command
   * @param commandId - The id of the command to delete
   * @param options - The options for deleting a command
   */
  deleteGlobalCommand(
    applicationId: Snowflake,
    commandId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Overwrites global commands
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#bulk-overwrite-global-application-commands}
   * @param applicationId - The application id to overwrite commands for
   * @param body - The data for overwriting commands
   * @param options - The options for overwriting commands
   */
  bulkOverwriteGlobalCommands(
    applicationId: Snowflake,
    body: RESTPutAPIApplicationCommandsJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPutAPIApplicationCommandsResult>;
  /**
   * Fetches all commands for a guild
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#get-guild-application-commands}
   * @param applicationId - The application id to fetch commands for
   * @param guildId - The guild id to fetch commands for
   * @param query - The data for fetching commands
   * @param options - The options for fetching commands
   */
  getGuildCommands(
    applicationId: Snowflake,
    guildId: Snowflake,
    query?: RESTGetAPIApplicationGuildCommandsQuery,
    options?: Pick<RestOptions, "signal"> & {
      locale?: Locale;
    },
  ): Promise<RESTGetAPIApplicationGuildCommandsResult>;
  /**
   * Creates a new command for a guild
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#create-guild-application-command}
   * @param applicationId - The application id to create the command for
   * @param guildId - The guild id to create the command for
   * @param body - The data for creating the command
   * @param options - The options for creating the command
   */
  createGuildCommand(
    applicationId: Snowflake,
    guildId: Snowflake,
    body: RESTPostAPIApplicationGuildCommandsJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPostAPIApplicationGuildCommandsResult>;
  /**
   * Fetches a guild command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#get-guild-application-command}
   * @param applicationId - The application id to fetch the command from
   * @param guildId - The guild id to fetch the command from
   * @param commandId - The command id to fetch
   * @param options - The options for fetching the command
   */
  getGuildCommand(
    applicationId: Snowflake,
    guildId: Snowflake,
    commandId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIApplicationGuildCommandResult>;
  /**
   * Edits a guild command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#edit-guild-application-command}
   * @param applicationId - The application id of the command
   * @param guildId - The guild id of the command
   * @param commandId - The command id to edit
   * @param body - The data for editing the command
   * @param options - The options for editing the command
   */
  editGuildCommand(
    applicationId: Snowflake,
    guildId: Snowflake,
    commandId: Snowflake,
    body: RESTPatchAPIApplicationGuildCommandJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPatchAPIApplicationGuildCommandResult>;
  /**
   * Deletes a guild command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#delete-guild-application-command}
   * @param applicationId - The application id of the command
   * @param guildId - The guild id of the command
   * @param commandId - The id of the command to delete
   * @param options - The options for deleting the command
   */
  deleteGuildCommand(
    applicationId: Snowflake,
    guildId: Snowflake,
    commandId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Bulk overwrites guild commands
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#bulk-overwrite-guild-application-commands}
   * @param applicationId - The application id to overwrite commands for
   * @param guildId - The guild id to overwrite commands for
   * @param body - The data for overwriting commands
   * @param options - The options for overwriting the commands
   */
  bulkOverwriteGuildCommands(
    applicationId: Snowflake,
    guildId: Snowflake,
    body: RESTPutAPIApplicationGuildCommandsJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPutAPIApplicationGuildCommandsResult>;
  /**
   * Fetches the permissions for a guild command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#get-guild-application-command-permissions}
   * @param applicationId - The application id to get the permissions for
   * @param guildId - The guild id of the command
   * @param commandId - The command id to get the permissions for
   * @param options - The option for fetching the command
   */
  getGuildCommandPermissions(
    applicationId: Snowflake,
    guildId: Snowflake,
    commandId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildApplicationCommandPermissions>;
  /**
   * Fetches all permissions for all commands in a guild
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#get-application-command-permissions}
   * @param applicationId - The application id to get the permissions for
   * @param guildId - The guild id to get the permissions for
   * @param options - The options for fetching permissions
   */
  getGuildCommandsPermissions(
    applicationId: Snowflake,
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildApplicationCommandsPermissionsResult>;
  /**
   * Edits the permissions for a guild command
   *
   * @see {@link https://discord.com/developers/docs/interactions/application-commands#edit-application-command-permissions}
   * @param userToken - The token of the user to edit permissions on behalf of
   * @param applicationId - The application id to edit the permissions for
   * @param guildId - The guild id to edit the permissions for
   * @param commandId - The id of the command to edit the permissions for
   * @param body - The data for editing the permissions
   * @param options - The options for editing the permissions
   */
  editGuildCommandPermissions(
    userToken: string,
    applicationId: Snowflake,
    guildId: Snowflake,
    commandId: Snowflake,
    body: RESTPutAPIApplicationCommandPermissionsJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildApplicationCommandPermissions>;
}

interface ApplicationsApi {
  /**
   * Fetches the application associated with the requesting bot user.
   *
   * @see {@link https://discord.com/developers/docs/resources/application#get-current-application}
   * @param options - The options for fetching the application
   */
  getCurrent(options?: Pick<RestOptions, "signal">): Promise<APIApplication>;
  /**
   * Edits properties of the application associated with the requesting bot user.
   *
   * @see {@link https://discord.com/developers/docs/resources/application#edit-current-application}
   * @param body - The new application data
   * @param options - The options for editing the application
   */
  editCurrent(
    body: RESTPatchCurrentApplicationJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplication>;
  /**
   * Fetches all emojis of an application
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#list-application-emojis}
   * @param applicationId - The id of the application to fetch the emojis of
   * @param options - The options for fetching the emojis
   */
  getEmojis(
    applicationId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIApplicationEmojisResult>;
  /**
   * Fetches an emoji of an application
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#get-application-emoji}
   * @param applicationId - The id of the application to fetch the emoji of
   * @param emojiId - The id of the emoji to fetch
   * @param options - The options for fetching the emoji
   */
  getEmoji(
    applicationId: Snowflake,
    emojiId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationEmoji>;
  /**
   * Creates a new emoji of an application
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#create-application-emoji}
   * @param applicationId - The id of the application to create the emoji of
   * @param body - The data for creating the emoji
   * @param options - The options for creating the emoji
   */
  createEmoji(
    applicationId: Snowflake,
    body: RESTPostAPIApplicationEmojiJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationEmoji>;
  /**
   * Edits an emoji of an application
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#modify-application-emoji}
   * @param applicationId - The id of the application to edit the emoji of
   * @param emojiId - The id of the emoji to edit
   * @param body - The data for editing the emoji
   * @param options - The options for editing the emoji
   */
  editEmoji(
    applicationId: Snowflake,
    emojiId: Snowflake,
    body: RESTPatchAPIApplicationEmojiJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationEmoji>;
  /**
   * Deletes an emoji of an application
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#delete-application-emoji}
   * @param applicationId - The id of the application to delete the emoji of
   * @param emojiId - The id of the emoji to delete
   * @param options - The options for deleting the emoji
   */
  deleteEmoji(
    applicationId: Snowflake,
    emojiId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Fetches an activity instance of an application
   *
   * @see {@link https://docs.discord.com/developers/resources/application#get-application-activity-instance}
   * @param applicationId - The id of the application to fetch the activity instance of
   * @param instanceId - The id of the activity instance to fetch
   * @param options - The options for fetching the activity instance
   */
  getActivityInstance(
    applicationId: Snowflake,
    instanceId: string,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIActivityInstance>;
}

interface ChannelsApi {
  /**
   * Sends a message in a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/message#create-message}
   * @param channelId - The id of the channel to send the message in
   * @param body - The data for sending the message
   * @param options - The options for sending the message
   */
  createMessage(
    channelId: Snowflake,
    body: CreateMessageOptions,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIMessage>;
  /**
   * Edits a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#edit-message}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to edit
   * @param body - The data for editing the message
   * @param options - The options for editing the message
   */
  editMessage(
    channelId: Snowflake,
    messageId: Snowflake,
    body: EditMessageOptions,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIMessage>;
  /**
   * Fetches the reactions for a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#get-reactions}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to get the reactions for
   * @param emoji - The emoji to get the reactions for
   * @param query - The query options for fetching the reactions
   * @param options - The options for fetching the message reactions
   */
  getMessageReactions(
    channelId: Snowflake,
    messageId: Snowflake,
    emoji: string,
    query?: RESTGetAPIChannelMessageReactionUsersQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelMessageReactionUsersResult>;
  /**
   * Deletes a reaction for the current user
   *
   * @see {@link https://discord.com/developers/docs/resources/message#delete-own-reaction}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to delete the reaction for
   * @param emoji - The emoji to delete the reaction for
   * @param options - The options for deleting the reaction
   */
  deleteOwnMessageReaction(
    channelId: Snowflake,
    messageId: Snowflake,
    emoji: string,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Deletes a reaction for a user
   *
   * @see {@link https://discord.com/developers/docs/resources/message#delete-user-reaction}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to delete the reaction for
   * @param emoji - The emoji to delete the reaction for
   * @param userId - The id of the user to delete the reaction for
   * @param options - The options for deleting the reaction
   */
  deleteUserMessageReaction(
    channelId: Snowflake,
    messageId: Snowflake,
    emoji: string,
    userId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Deletes all reactions for a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#delete-all-reactions}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to delete the reactions for
   * @param options - The options for deleting the reactions
   */
  deleteAllMessageReactions(
    channelId: Snowflake,
    messageId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Deletes all reactions of an emoji for a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#delete-all-reactions-for-emoji}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to delete the reactions for
   * @param emoji - The emoji to delete the reactions for
   * @param options - The options for deleting the reactions
   */
  deleteAllMessageReactionsForEmoji(
    channelId: Snowflake,
    messageId: Snowflake,
    emoji: string,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Adds a reaction to a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#create-reaction}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to add the reaction to
   * @param emoji - The emoji to add the reaction with
   * @param options - The options for adding the reaction
   */
  addMessageReaction(
    channelId: Snowflake,
    messageId: Snowflake,
    emoji: string,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Fetches a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#get-channel}
   * @param channelId - The id of the channel
   * @param options - The options for fetching the channel
   */
  get(channelId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIChannel>;
  /**
   * Edits a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#modify-channel}
   * @param channelId - The id of the channel to edit
   * @param body - The new channel data
   * @param options - The options for editing the channel
   */
  edit(
    channelId: Snowflake,
    body: RESTPatchAPIChannelJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIChannel>;
  /**
   * Deletes a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#deleteclose-channel}
   * @param channelId - The id of the channel to delete
   * @param options - The options for deleting the channel
   */
  delete(
    channelId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIChannel>;
  /**
   * Fetches the messages of a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/message#get-channel-messages}
   * @param channelId - The id of the channel to fetch messages from
   * @param query - The query options for fetching messages
   * @param options - The options for fetching the messages
   */
  getMessages(
    channelId: Snowflake,
    query?: RESTGetAPIChannelMessagesQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelMessagesResult>;
  /**
   * Shows a typing indicator in a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#trigger-typing-indicator}
   * @param channelId - The id of the channel to show the typing indicator in
   * @param options - The options for showing the typing indicator
   */
  showTyping(channelId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<void>;
  /**
   * Fetches the pinned messages of a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#get-pinned-messages}
   * @param channelId - The id of the channel to fetch pinned messages from
   * @param options - The options for fetching the pinned messages
   */
  getPins(
    channelId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelPinsResult>;
  /**
   * Pins a message in a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#pin-message}
   * @param channelId - The id of the channel to pin the message in
   * @param messageId - The id of the message to pin
   * @param options - The options for pinning the message
   */
  pinMessage(
    channelId: Snowflake,
    messageId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Deletes a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#delete-message}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to delete
   * @param options - The options for deleting the message
   */
  deleteMessage(
    channelId: Snowflake,
    messageId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Bulk deletes messages
   *
   * @see {@link https://discord.com/developers/docs/resources/message#bulk-delete-messages}
   * @param channelId - The id of the channel the messages are in
   * @param messageIds - The ids of the messages to delete
   * @param options - The options for deleting the messages
   */
  bulkDeleteMessages(
    channelId: Snowflake,
    messageIds: Snowflake[],
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetches a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#get-channel-message}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to fetch
   * @param options - The options for fetching the message
   */
  getMessage(
    channelId: Snowflake,
    messageId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIMessage>;
  /**
   * Crossposts a message
   *
   * @see {@link https://discord.com/developers/docs/resources/message#crosspost-message}
   * @param channelId - The id of the channel the message is in
   * @param messageId - The id of the message to crosspost
   * @param options - The options for crossposting the message
   */
  crosspostMessage(
    channelId: Snowflake,
    messageId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIMessage>;
  /**
   * Unpins a message in a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#unpin-message}
   * @param channelId - The id of the channel to unpin the message in
   * @param messageId - The id of the message to unpin
   * @param options - The options for unpinning the message
   */
  unpinMessage(
    channelId: Snowflake,
    messageId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Follows an announcement channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#follow-announcement-channel}
   * @param channelId - The id of the announcement channel to follow
   * @param webhookChannelId - The id of the webhook channel to follow the announcements in
   * @param options - The options for following the announcement channel
   */
  followAnnouncements(
    channelId: Snowflake,
    webhookChannelId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIFollowedChannel>;
  /**
   * Creates a new invite for a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#create-channel-invite}
   * @param channelId - The id of the channel to create an invite for
   * @param body - The data for creating the invite
   * @param options - The options for creating the invite
   */
  createInvite(
    channelId: Snowflake,
    body: CreateInviteOptions,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIExtendedInvite>;
  /**
   * Fetches the invites of a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#get-channel-invites}
   * @param channelId - The id of the channel to fetch invites from
   * @param options - The options for fetching the invites
   */
  getInvites(
    channelId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelInvitesResult>;
  /**
   * Creates a new thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#start-thread-from-message}
   * @see {@link https://discord.com/developers/docs/resources/channel#start-thread-without-message}
   * @param channelId - The id of the channel to start the thread in
   * @param body - The data for starting the thread
   * @param messageId - The id of the message to start the thread from
   * @param options - The options for starting the thread
   */
  createThread(
    channelId: Snowflake,
    body: RESTPostAPIChannelThreadsJSONBody,
    messageId?: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<RESTPostAPIChannelThreadsResult>;
  /**
   * Creates a new forum post
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#start-thread-in-forum-or-media-channel}
   * @param channelId - The id of the forum channel to start the thread in
   * @param body - The data for starting the thread
   * @param options - The options for starting the thread
   */
  createForumThread(
    channelId: Snowflake,
    body: StartForumThreadOptions,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<RESTPostAPIChannelThreadsResult>;
  /**
   * Fetches the archived threads of a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#list-public-archived-threads}
   * @see {@link https://discord.com/developers/docs/resources/channel#list-private-archived-threads}
   * @param channelId - The id of the channel to fetch archived threads from
   * @param archivedStatus - The archived status of the threads to fetch
   * @param query - The options for fetching archived threads
   * @param options - The options for fetching archived threads
   */
  getArchivedThreads(
    channelId: Snowflake,
    archivedStatus: "private" | "public",
    query?: RESTGetAPIChannelThreadsArchivedQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelUsersThreadsArchivedResult>;
  /**
   * Fetches the private joined archived threads of a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#list-joined-private-archived-threads}
   * @param channelId - The id of the channel to fetch joined archived threads from
   * @param query - The options for fetching joined archived threads
   * @param options - The options for fetching joined archived threads
   */
  getJoinedPrivateArchivedThreads(
    channelId: Snowflake,
    query?: RESTGetAPIChannelThreadsArchivedQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelUsersThreadsArchivedResult>;
  /**
   * Creates a new webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#create-webhook}
   * @param channelId - The id of the channel to create the webhook in
   * @param body - The data for creating the webhook
   * @param options - The options for creating the webhook
   */
  createWebhook(
    channelId: Snowflake,
    body: RESTPostAPIChannelWebhookJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIWebhook>;
  /**
   * Fetches the webhooks of a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#get-channel-webhooks}
   * @param channelId - The id of the channel
   */
  getWebhooks(channelId: Snowflake): Promise<RESTGetAPIChannelWebhooksResult>;
  /**
   * Edits the permission overwrite for a user or role in a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#edit-channel-permissions}
   * @param channelId - The id of the channel to edit the permission overwrite in
   * @param overwriteId - The id of the user or role to edit the permission overwrite for
   * @param body - The data for editing the permission overwrite
   * @param options - The options for editing the permission overwrite
   */
  editPermissionOverwrite(
    channelId: Snowflake,
    overwriteId: Snowflake,
    body: RESTPutAPIChannelPermissionJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Deletes the permission overwrite for a user or role in a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#delete-channel-permission}
   * @param channelId - The id of the channel to delete the permission overwrite in
   * @param overwriteId - The id of the user or role to delete the permission overwrite for
   * @param options - The options for deleting the permission overwrite
   */
  deletePermissionOverwrite(
    channelId: Snowflake,
    overwriteId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Sends a soundboard sound in a channel
   *
   * @see {@link https://discord.com/developers/docs/resources/soundboard#send-soundboard-sound}
   * @param channelId - The id of the channel to send the soundboard sound in
   * @param body - The data for sending the soundboard sound
   * @param options - The options for sending the soundboard sound
   */
  sendSoundboardSound(
    channelId: Snowflake,
    body: RESTPostAPISoundboardSendSoundJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Adds a recipient to a group DM channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#group-dm-add-recipient}
   * @param channelId - The id of the channel to add the recipient to
   * @param userId - The id of the user to add as a recipient
   * @param body - The data for adding the recipient
   * @param options - The options for adding the recipient
   */
  addGroupDMRecipient(
    channelId: Snowflake,
    userId: Snowflake,
    body: RESTPutAPIChannelRecipientJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Removes a recipient from a group DM channel
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#group-dm-remove-recipient}
   * @param channelId - The id of the channel to remove the recipient from
   * @param userId - The id of the user to remove as a recipient
   * @param options - The options for removing the recipient
   */
  removeGroupDMRecipient(
    channelId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
}

interface GatewayApi {
  /**
   * Gets gateway information.
   *
   * @see {@link https://discord.com/developers/docs/events/gateway#get-gateway}
   * @param options - The options for fetching the gateway information
   */
  get(options?: Pick<RestOptions, "signal">): Promise<APIGatewayInfo>;
  /**
   * Gets gateway information with additional metadata.
   *
   * @see {@link https://discord.com/developers/docs/events/gateway#get-gateway-bot}
   * @param options - The options for fetching the gateway information
   */
  getBot(options?: Pick<RestOptions, "signal">): Promise<APIGatewayBotInfo>;
}

interface GuildsApi {
  /**
   * Fetches a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild}
   * @param guildId - The id of the guild
   * @param query - The query options for fetching the guild
   * @param options - The options for fetching the guild
   */
  get(
    guildId: Snowflake,
    query?: RESTGetAPIGuildQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildResult>;
  /**
   * Fetches a guild preview
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-preview}
   * @param guildId - The id of the guild to fetch the preview from
   * @param options - The options for fetching the guild preview
   */
  getPreview(guildId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIGuildPreview>;
  /**
   * Edits a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild}
   * @param guildId - The id of the guild to edit
   * @param body - The new guild data
   * @param options - The options for editing the guild
   */
  edit(
    guildId: Snowflake,
    body: RESTPatchAPIGuildJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuild>;
  /**
   * Adds user to the guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#add-guild-member}
   * @param guildId - The id of the guild to add the user to
   * @param userId - The id of the user to add
   * @param body - The data for adding users to the guild
   * @param options - The options for adding users to the guild
   */
  addMember(
    guildId: Snowflake,
    userId: Snowflake,
    body: RESTPutAPIGuildMemberJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPutAPIGuildMemberResult>;
  /**
   * Fetches members of a guild.
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#list-guild-members}
   * @param guildId - The id of the guild
   * @param query - The query for fetching the guild members
   * @param options - The options for fetching the guild members
   */
  getMembers(
    guildId: Snowflake,
    query?: RESTGetAPIGuildMembersQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildMembersResult>;
  /**
   * Fetches a guild's channels
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-channels}
   * @param guildId - The id of the guild to fetch the channels from
   * @param options - The options for fetching the guild channels
   */
  getChannels(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildChannelsResult>;
  /**
   * Creates a guild channel
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#create-guild-channel}
   * @param guildId - The id of the guild to create the channel in
   * @param body - The data to create the new channel
   * @param options - The options for creating the guild channel
   */
  createChannel(
    guildId: Snowflake,
    body: RESTPostAPIGuildChannelJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIChannel>;
  /**
   * Edits a guild channel's positions
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-channel-positions}
   * @param guildId - The id of the guild to edit the channel positions from
   * @param body - The data to edit the channel positions with
   * @param options - The options for editing the guild channel positions
   */
  setChannelPositions(
    guildId: Snowflake,
    body: RESTPatchAPIGuildChannelPositionsJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetches the active threads in a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#list-active-guild-threads}
   * @param guildId - The id of the guild to fetch the active threads from
   * @param options - The options for fetching the active threads
   */
  getActiveThreads(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIThreadList>;
  /**
   * Fetches a guild member ban
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-ban}
   * @param guildId - The id of the guild to fetch the ban from
   * @param userId - The id of the user to fetch the ban
   * @param options - The options for fetching the ban
   */
  getMemberBan(
    guildId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIBan>;
  /**
   * Fetches guild member bans
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-bans}
   * @param guildId - The id of the guild to fetch the bans from
   * @param query - The query options for fetching the bans
   * @param options - The options for fetching the bans
   */
  getMemberBans(
    guildId: Snowflake,
    query?: RESTGetAPIGuildBansQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildBansResult>;
  /**
   * Bans a user from a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#create-guild-ban}
   * @param guildId - The id of the guild to ban the member in
   * @param userId - The id of the user to ban
   * @param body - The payload for banning the user
   * @param options - The options for banning the user
   */
  banUser(
    guildId: Snowflake,
    userId: Snowflake,
    body?: RESTPutAPIGuildBanJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Unbans a user from a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#remove-guild-ban}
   * @param guildId - The id of the guild to unban the member in
   * @param userId - The id of the user to unban
   * @param options - The options for unbanning the user
   */
  unbanUser(
    guildId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Bulk ban users from a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#bulk-guild-ban}
   * @param guildId - The id of the guild to bulk ban users in
   * @param body - The data for bulk banning users
   * @param options - The options for bulk banning users
   */
  bulkBanUsers(
    guildId: Snowflake,
    body: RESTPostAPIGuildBulkBanJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<RESTPostAPIGuildBulkBanResult>;
  /**
   * Gets all the roles in a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-roles}
   * @param guildId - The id of the guild to fetch the roles from
   * @param options - The options for fetching the guild roles
   */
  getRoles(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildRolesResult>;
  /**
   * Get a role in a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-role}
   * @param guildId - The id of the guild to fetch the role from
   * @param roleId - The id of the role to fetch
   * @param options - The options for fetching the guild role
   */
  getRole(
    guildId: Snowflake,
    roleId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIRole>;
  /**
   * Creates a guild role
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#create-guild-role}
   * @param guildId - The id of the guild to create the role in
   * @param body - The data to create the role with
   * @param options - The options for creating the guild role
   */
  createRole(
    guildId: Snowflake,
    body: RESTPostAPIGuildRoleJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIRole>;
  /**
   * Sets role positions in a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-role-positions}
   * @param guildId - The id of the guild to set role positions for
   * @param body - The data for setting a role position
   * @param options - The options for setting role positions
   */
  setRolePositions(
    guildId: Snowflake,
    body: RESTPatchAPIGuildRolePositionsJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<RESTPatchAPIGuildRolePositionsResult>;
  /**
   * Edits a guild role
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-role}
   * @param guildId - The id of the guild to edit the role in
   * @param roleId - The id of the role to edit
   * @param body - data for editing the role
   * @param options - The options for editing the guild role
   */
  editRole(
    guildId: Snowflake,
    roleId: Snowflake,
    body: RESTPatchAPIGuildRoleJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIRole>;
  /**
   * Deletes a guild role
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#delete-guild-role}
   * @param guildId - The id of the guild to delete the role in
   * @param roleId - The id of the role to delete
   * @param options - The options for deleting the guild role
   */
  deleteRole(
    guildId: Snowflake,
    roleId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetch the number of members that can be pruned from a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-prune-count}
   * @param guildId - The id of the guild to fetch the number of pruned members from
   * @param query - The query options for fetching the number of pruned members
   * @param options - The options for fetching the number of pruned members
   */
  getPruneCount(
    guildId: Snowflake,
    query?: RESTGetAPIGuildPruneCountQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildPruneCountResult>;
  /**
   * Prunes members in a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#begin-guild-prune}
   * @param guildId - The id of the guild to prune members in
   * @param body - The options for pruning members
   * @param options - The options for initiating the prune
   */
  beginPrune(
    guildId: Snowflake,
    body?: RESTPostAPIGuildPruneJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<RESTPostAPIGuildPruneResult>;
  /**
   * Fetches voice regions for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-voice-regions}
   * @param guildId - The id of the guild to fetch the voice regions from
   * @param options - The options for fetching the voice regions
   */
  getVoiceRegions(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildVoiceRegionsResult>;
  /**
   * Fetches the invites for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-invites}
   * @param guildId - The id of the guild to fetch the invites from
   * @param options - The options for fetching the invites
   */
  getInvites(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildInvitesResult>;
  /**
   * Fetches the integrations for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-integrations}
   * @param guildId - The id of the guild to fetch the integrations from
   * @param options - The options for fetching the integrations
   */
  getIntegrations(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildIntegrationsResult>;
  /**
   * Deletes an integration from a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#delete-guild-integration}
   * @param guildId - The id of the guild to delete the integration from
   * @param integrationId - The id of the integration to delete
   * @param options - The options for deleting the integration
   */
  deleteIntegration(
    guildId: Snowflake,
    integrationId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetches the widget settings for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-widget-settings}
   * @param guildId - The id of the guild to fetch the widget settings from
   * @param options - The options for fetching the widget settings
   */
  getWidgetSettings(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildWidgetSettings>;
  /**
   * Edits the widget settings for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-widget}
   * @param guildId - The id of the guild to edit the widget settings from
   * @param body - The new widget settings data
   * @param options - The options for editing the widget settings
   */
  editWidgetSettings(
    guildId: Snowflake,
    body: RESTPatchAPIGuildWidgetSettingsJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuildWidgetSettings>;
  /**
   * Fetches the widget for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-widget}
   * @param guildId - The id of the guild to fetch the widget from
   * @param options - The options for fetching the widget
   */
  getWidget(guildId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIGuildWidget>;
  /**
   * Fetches the vanity url for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-vanity-url}
   * @param guildId - The id of the guild to fetch the vanity url from
   * @param options - The options for fetching the vanity url
   */
  getVanityURL(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildVanityUrlResult>;
  /**
   * Fetches the widget image for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-widget-image}
   * @param guildId - The id of the guild to fetch the widget image from
   * @param style - The style of the widget image
   * @param options - The options for fetching the widget image
   */
  getWidgetImage(
    guildId: Snowflake,
    style?: GuildWidgetStyle,
    options?: Pick<RestOptions, "signal">,
  ): Promise<ArrayBuffer>;
  /**
   * Fetches the welcome screen for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-welcome-screen}
   * @param guildId - The id of the guild to fetch the welcome screen from
   * @param options - The options for fetching the welcome screen
   */
  getWelcomeScreen(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildWelcomeScreen>;
  /**
   * Edits the welcome screen for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-welcome-screen}
   * @param guildId - The id of the guild to edit the welcome screen for
   * @param body - The new welcome screen data
   * @param options - The options for editing the welcome screen
   */
  editWelcomeScreen(
    guildId: Snowflake,
    body?: RESTPatchAPIGuildWelcomeScreenJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuildWelcomeScreen>;
  /**
   * Fetches all emojis for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#list-guild-emojis}
   * @param guildId - The id of the guild to fetch the emojis from
   * @param options - The options for fetching the emojis
   */
  getEmojis(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildEmojisResult>;
  /**
   * Fetches an emoji for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#get-guild-emoji}
   * @param guildId - The id of the guild to fetch the emoji from
   * @param emojiId - The id of the emoji to fetch
   * @param options - The options for fetching the emoji
   */
  getEmoji(
    guildId: Snowflake,
    emojiId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIEmoji>;
  /**
   * Creates a new emoji for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#create-guild-emoji}
   * @param guildId - The id of the guild to create the emoji from
   * @param body - The data for creating the emoji
   * @param options - The options for creating the emoji
   */
  createEmoji(
    guildId: Snowflake,
    body: RESTPostAPIGuildEmojiJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIEmoji>;
  /**
   * Edits an emoji for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#modify-guild-emoji}
   * @param guildId - The id of the guild to edit the emoji from
   * @param emojiId - The id of the emoji to edit
   * @param body - The data for editing the emoji
   * @param options - The options for editing the emoji
   */
  editEmoji(
    guildId: Snowflake,
    emojiId: Snowflake,
    body: RESTPatchAPIGuildEmojiJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIEmoji>;
  /**
   * Deletes an emoji for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/emoji#delete-guild-emoji}
   * @param guildId - The id of the guild to delete the emoji from
   * @param emojiId - The id of the emoji to delete
   * @param options - The options for deleting the emoji
   */
  deleteEmoji(
    guildId: Snowflake,
    emojiId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetches all scheduled events for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-scheduled-event#list-scheduled-events-for-guild}
   * @param guildId - The id of the guild to fetch the scheduled events from
   * @param query - The query options for fetching the scheduled events
   * @param options - The options for fetching the scheduled events
   */
  getScheduledEvents(
    guildId: Snowflake,
    query?: RESTGetAPIGuildScheduledEventsQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildScheduledEventsResult>;
  /**
   * Creates a new scheduled event for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-scheduled-event#create-guild-scheduled-event}
   * @param guildId - The id of the guild to create the scheduled event from
   * @param body - The data to create the event with
   * @param options - The options for creating the scheduled event
   */
  createScheduledEvent(
    guildId: Snowflake,
    body: RESTPostAPIGuildScheduledEventJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuildScheduledEvent>;
  /**
   * Fetches a scheduled event for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-scheduled-event#get-guild-scheduled-event}
   * @param guildId - The id of the guild to fetch the scheduled event from
   * @param eventId - The id of the scheduled event to fetch
   * @param query - The options for fetching the scheduled event
   * @param options - The options for fetching the scheduled event
   */
  getScheduledEvent(
    guildId: Snowflake,
    eventId: Snowflake,
    query?: RESTGetAPIGuildScheduledEventQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildScheduledEvent>;
  /**
   * Edits a scheduled event for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-scheduled-event#modify-guild-scheduled-event}
   * @param guildId - The id of the guild to edit the scheduled event from
   * @param eventId - The id of the scheduled event to edit
   * @param body - The new event data
   * @param options - The options for editing the scheduled event
   */
  editScheduledEvent(
    guildId: Snowflake,
    eventId: Snowflake,
    body: RESTPatchAPIGuildScheduledEventJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuildScheduledEvent>;
  /**
   * Deletes a scheduled event for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-scheduled-event#delete-guild-scheduled-event}
   * @param guildId - The id of the guild to delete the scheduled event from
   * @param eventId - The id of the scheduled event to delete
   * @param options - The options for deleting the scheduled event
   */
  deleteScheduledEvent(
    guildId: Snowflake,
    eventId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Gets all users that are interested in a scheduled event
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-scheduled-event#get-guild-scheduled-event-users}
   * @param guildId - The id of the guild to fetch the scheduled event users from
   * @param eventId - The id of the scheduled event to fetch the users for
   * @param query - The options for fetching the scheduled event users
   * @param options - The options for fetching the scheduled event users
   */
  getScheduledEventUsers(
    guildId: Snowflake,
    eventId: Snowflake,
    query?: RESTGetAPIGuildScheduledEventUsersQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildScheduledEventUsersResult>;
  /**
   * Fetches all the templates for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-template#get-guild-templates}
   * @param guildId - The id of the guild to fetch the templates from
   * @param options - The options for fetching the templates
   */
  getTemplates(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildTemplatesResult>;
  /**
   * Syncs a template for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-template#sync-guild-template}
   * @param guildId - The id of the guild to sync the template from
   * @param templateCode - The code of the template to sync
   * @param options - The options for syncing the template
   */
  syncTemplate(
    guildId: Snowflake,
    templateCode: string,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APITemplate>;
  /**
   * Edits a template for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-template#modify-guild-template}
   * @param guildId - The id of the guild to edit the template from
   * @param templateCode - The code of the template to edit
   * @param body - The data for editing the template
   * @param options - The options for editing the template
   */
  editTemplate(
    guildId: Snowflake,
    templateCode: string,
    body: RESTPatchAPIGuildTemplateJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APITemplate>;
  /**
   * Deletes a template for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-template#delete-guild-template}
   * @param guildId - The id of the guild to delete the template from
   * @param templateCode - The code of the template to delete
   * @param options - The options for deleting the template
   */
  deleteTemplate(
    guildId: Snowflake,
    templateCode: string,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Fetches all the stickers for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#list-guild-stickers}
   * @param guildId - The id of the guild to fetch the stickers from
   * @param options - The options for fetching the stickers
   */
  getStickers(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildStickersResult>;
  /**
   * Fetches a sticker for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#get-guild-sticker}
   * @param guildId - The id of the guild to fetch the sticker from
   * @param stickerId - The id of the sticker to fetch
   * @param options - The options for fetching the sticker
   */
  getSticker(
    guildId: Snowflake,
    stickerId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APISticker>;
  /**
   * Creates a sticker for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#create-guild-sticker}
   * @param guildId - The id of the guild to create the sticker for
   * @param body - The data for creating the sticker
   * @param options - The options for creating the sticker
   */
  createSticker(
    guildId: Snowflake,
    body: CreateStickerOptions,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APISticker>;
  /**
   * Edits a sticker for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#modify-guild-sticker}
   * @param guildId - The id of the guild to edit the sticker from
   * @param stickerId - The id of the sticker to edit
   * @param body - The data for editing the sticker
   * @param options - The options for editing the sticker
   */
  editSticker(
    guildId: Snowflake,
    stickerId: Snowflake,
    body: RESTPatchAPIGuildStickerJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APISticker>;
  /**
   * Deletes a sticker for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#delete-guild-sticker}
   * @param guildId - The id of the guild to delete the sticker from
   * @param stickerId - The id of the sticker to delete
   * @param options - The options for deleting the sticker
   */
  deleteSticker(
    guildId: Snowflake,
    stickerId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetches the audit logs for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/audit-log#get-guild-audit-log}
   * @param guildId - The id of the guild to fetch the audit logs from
   * @param query - The query options for fetching the audit logs
   * @param options - The options for fetching the audit logs
   */
  getAuditLogs(
    guildId: Snowflake,
    query?: RESTGetAPIAuditLogQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIAuditLog>;
  /**
   * Fetches all auto moderation rules for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/auto-moderation#list-auto-moderation-rules-for-guild}
   * @param guildId - The id of the guild to fetch the auto moderation rules from
   * @param options - The options for fetching the auto moderation rules
   */
  getAutoModerationRules(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIAutoModerationRulesResult>;
  /**
   * Fetches an auto moderation rule for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/auto-moderation#get-auto-moderation-rule}
   * @param guildId - The id of the guild to fetch the auto moderation rule from
   * @param ruleId - The id of the auto moderation rule to fetch
   * @param options - The options for fetching the auto moderation rule
   */
  getAutoModerationRule(
    guildId: Snowflake,
    ruleId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIAutoModerationRule>;
  /**
   * Creates a new auto moderation rule for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/auto-moderation#create-auto-moderation-rule}
   * @param guildId - The id of the guild to create the auto moderation rule from
   * @param body - The data for creating the auto moderation rule
   * @param options - The options for creating the auto moderation rule
   */
  createAutoModerationRule(
    guildId: Snowflake,
    body: RESTPostAPIAutoModerationRuleJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIAutoModerationRule>;
  /**
   * Edits an auto moderation rule for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/auto-moderation#modify-auto-moderation-rule}
   * @param guildId - The id of the guild to edit the auto moderation rule from
   * @param ruleId - The id of the auto moderation rule to edit
   * @param body - The data for editing the auto moderation rule
   * @param options - The options for editing the auto moderation rule
   */
  editAutoModerationRule(
    guildId: Snowflake,
    ruleId: Snowflake,
    body: RESTPatchAPIAutoModerationRuleJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIAutoModerationRule>;
  /**
   * Deletes an auto moderation rule for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/auto-moderation#delete-auto-moderation-rule}
   * @param guildId - The id of the guild to delete the auto moderation rule from
   * @param ruleId - The id of the auto moderation rule to delete
   * @param options - The options for deleting the auto moderation rule
   */
  deleteAutoModerationRule(
    guildId: Snowflake,
    ruleId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetches a guild member
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-member}
   * @param guildId - The id of the guild
   * @param userId - The id of the user
   * @param options - The options for fetching the guild member
   */
  getMember(
    guildId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildMember>;
  /**
   * Searches for guild members
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#search-guild-members}
   * @param guildId - The id of the guild to search in
   * @param query - The query to search for
   * @param options - The options for searching for guild members
   */
  searchForMembers(
    guildId: Snowflake,
    query: RESTGetAPIGuildMembersSearchQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildMembersSearchResult>;
  /**
   * Searches for messages.
   *
   * @see {@link https://docs.discord.com/developers/resources/message#search-guild-messages}
   * @param guildId - The id of the guild to search in
   * @param query - The query to search for
   * @param options - The options for searching for messages
   */
  searchForMessages(
    guildId: Snowflake,
    query: RESTGetAPIGuildMessagesSearchQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildMessagesSearchResult>;
  /**
   * Edits a guild member
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-member}
   * @param guildId - The id of the guild
   * @param userId - The id of the user
   * @param body - The data for editing the guild member
   * @param options - The options for editing the guild member
   */
  editMember(
    guildId: Snowflake,
    userId: Snowflake,
    body?: RESTPatchAPIGuildMemberJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuildMember>;
  /**
   * Removes a member from a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#remove-guild-member}
   * @param guildId - The id of the guild
   * @param userId - The id of the user
   * @param options - The options for removing the guild member
   */
  removeMember(
    guildId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Adds a role to a guild member
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#add-guild-member-role}
   * @param guildId - The id of the guild
   * @param userId - The id of the user
   * @param roleId - The id of the role
   * @param options - The options for adding a role to a guild member
   */
  addRoleToMember(
    guildId: Snowflake,
    userId: Snowflake,
    roleId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Removes a role from a guild member
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#remove-guild-member-role}
   * @param guildId - The id of the guild
   * @param userId - The id of the user
   * @param roleId - The id of the role
   * @param options - The options for removing a role from a guild member
   */
  removeRoleFromMember(
    guildId: Snowflake,
    userId: Snowflake,
    roleId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Fetches a guild template
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-template#get-guild-template}
   * @param templateCode - The code of the template
   * @param options - The options for fetching the guild template
   */
  getTemplate(templateCode: string, options?: Pick<RestOptions, "signal">): Promise<APITemplate>;
  /**
   * Creates a new template
   *
   * @see {@link https://discord.com/developers/docs/resources/guild-template#create-guild-template}
   * @param guildId - The id of the guild
   * @param body - The data for creating the template
   * @param options - The options for creating the template
   */
  createTemplate(
    guildId: Snowflake,
    body: RESTPostAPIGuildTemplatesJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APITemplate>;
  /**
   * Fetches webhooks for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#get-guild-webhooks}
   * @param id - The id of the guild
   */
  getWebhooks(id: Snowflake): Promise<RESTGetAPIGuildWebhooksResult>;
  /**
   * Fetches a guild onboarding
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#get-guild-onboarding}
   * @param guildId - The id of the guild
   * @param options - The options for fetching the guild onboarding
   */
  getOnboarding(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildOnboarding>;
  /**
   * Edits a guild onboarding
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-onboarding}
   * @param guildId - The id of the guild
   * @param body - The data for editing the guild onboarding
   * @param options - The options for editing the guild onboarding
   */
  editOnboarding(
    guildId: Snowflake,
    body: RESTPutAPIGuildOnboardingJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuildOnboarding>;
  /**
   * Fetches all the soundboard sounds for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/soundboard#list-guild-soundboard-sounds}
   * @param guildId - The id of the guild to fetch the soundboard sounds for
   * @param options - The options for fetching the soundboard sounds
   */
  getSoundboardSounds(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildSoundboardSoundsResult>;
  /**
   * Fetches a soundboard sound for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/soundboard#get-guild-soundboard-sound}
   * @param guildId - The id of the guild to fetch the soundboard sound for
   * @param soundId - The id of the soundboard sound to fetch
   * @param options - The options for fetching the soundboard sound
   */
  getSoundboardSound(
    guildId: Snowflake,
    soundId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APISoundboardSound>;
  /**
   * Creates a new soundboard sound for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/soundboard#create-guild-soundboard-sound}
   * @param guildId - The id of the guild to create the soundboard sound for
   * @param body - The data for creating the soundboard sound
   * @param options - The options for creating the soundboard sound
   */
  createSoundboardSound(
    guildId: Snowflake,
    body: RESTPostAPIGuildSoundboardSoundJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APISoundboardSound>;
  /**
   * Edits a soundboard sound for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/soundboard#modify-guild-soundboard-sound}
   * @param guildId - The id of the guild to edit the soundboard sound for
   * @param soundId - The id of the soundboard sound to edit
   * @param body - The data for editing the soundboard sound
   * @param options - The options for editing the soundboard sound
   */
  editSoundboardSound(
    guildId: Snowflake,
    soundId: Snowflake,
    body: RESTPatchAPIGuildSoundboardSoundJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APISoundboardSound>;
  /**
   * Deletes a soundboard sound for a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/soundboard#delete-guild-soundboard-sound}
   * @param guildId - The id of the guild to delete the soundboard sound for
   * @param soundId - The id of the soundboard sound to delete
   * @param options - The options for deleting the soundboard sound
   */
  deleteSoundboardSound(
    guildId: Snowflake,
    soundId: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<void>;
  /**
   * Modifies incident actions for a guild.
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-guild-incident-actions}
   * @param guildId - The id of the guild
   * @param body - The data for modifying guild incident actions
   * @param options - The options for modifying guild incident actions
   */
  editIncidentActions(
    guildId: Snowflake,
    body: RESTPutAPIGuildIncidentActionsJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIIncidentsData>;
  /**
   * Fetches role member counts for a guild.
   *
   * @see {@link https://docs.discord.com/developers/resources/guild#get-guild-role-member-counts}
   * @param guildId - The id of the guild to fetch role member counts for
   * @param options - The options for fetching role member counts
   */
  getRoleMemberCounts(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIGuildRoleMemberCountsResult>;
}

interface InvitesApi {
  /**
   * Fetches an invite
   *
   * @see {@link https://docs.discord.com/developers/resources/invite#get-invite}
   * @param code - The invite code
   * @param query - The options for fetching the invite
   * @param options - The options for fetching the invite
   */
  get(
    code: string,
    query?: RESTGetAPIInviteQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIInvite>;
  /**
   * Deletes an invite
   *
   * @see {@link https://docs.discord.com/developers/resources/invite#delete-invite}
   * @param code - The invite code
   * @param options - The options for deleting the invite
   */
  delete(code: string, options?: Pick<RestOptions, "reason" | "signal">): Promise<APIInvite>;
  /**
   * Fetches an invite's target users
   *
   * @see {@link https://docs.discord.com/developers/resources/invite#get-target-users}
   * @param code - The invite code
   * @param options - The options for fetching the invite target users
   * @returns
   */
  getTargetUsers(code: string, options?: Pick<RestOptions, "signal">): Promise<ArrayBuffer>;
  /**
   * Updates an invite's target users
   *
   * @see {@link https://docs.discord.com/developers/resources/invite#update-target-users}
   * @param code - The invite code
   * @param targetUsersFile - A CSV file with a single column of user ids
   * for all the users able to accept this invite
   * @param options - The options for updating the invite target users
   * @returns
   */
  updateTargetUsers(
    code: string,
    targetUsersFile: RestFile,
    options?: Pick<RestOptions, "signal">,
  ): Promise<undefined>;
  /**
   * Fetches an invite's target users job status
   *
   * @see {@link https://docs.discord.com/developers/resources/invite#get-target-users-job-status}
   * @param code - The invite code
   * @param options - The options for fetching the invite target users job status
   * @returns
   */
  getTargetUsersJobStatus(
    code: string,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIInviteTargetUsersJobStatusResult>;
}

interface MonetizationApi {
  /**
   * Fetches the SKUs for an application.
   *
   * @see {@link https://discord.com/developers/docs/resources/sku#list-skus}
   * @param applicationId - The application id to fetch SKUs for
   * @param options - The options for fetching the SKUs.
   */
  getSKUs(
    applicationId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPISKUsResult>;
  /**
   * Fetches subscriptions for an SKU.
   *
   * @see {@link https://discord.com/developers/docs/resources/subscription#list-sku-subscriptions}
   * @param skuId - The SKU id to fetch subscriptions for
   * @param query - The query options for fetching subscriptions
   * @param options - The options for fetching subscriptions
   */
  getSKUSubscriptions(
    skuId: Snowflake,
    query?: RESTGetAPISKUSubscriptionsQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPISKUSubscriptionsResult>;
  /**
   * Fetches a subscription for an SKU.
   *
   * @see {@link https://discord.com/developers/docs/resources/subscription#get-sku-subscription}
   * @param skuId - The SKU id to fetch subscription for
   * @param subscriptionId - The subscription id to fetch
   * @param options - The options for fetching the subscription
   */
  getSKUSubscription(
    skuId: Snowflake,
    subscriptionId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APISubscription>;
  /**
   * Fetches the entitlements for an application.
   *
   * @see {@link https://discord.com/developers/docs/resources/entitlement#list-entitlements}
   * @param applicationId - The application id to fetch entitlements for
   * @param query - The query options for fetching entitlements
   * @param options - The options for fetching entitlements
   */
  getEntitlements(
    applicationId: Snowflake,
    query?: RESTGetAPIEntitlementsQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIEntitlementsResult>;
  /**
   * Fetches an entitlement for an application.
   *
   * @see {@link https://discord.com/developers/docs/resources/entitlement#get-entitlement}
   * @param applicationId - The application id to fetch the entitlement for
   * @param entitlementId - The entitlement id to fetch
   * @param options - The options for fetching the entitlement
   */
  getEntitlement(
    applicationId: Snowflake,
    entitlementId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIEntitlement>;
  /**
   * Creates a test entitlement for an application's SKU.
   *
   * @see {@link https://discord.com/developers/docs/resources/entitlement#create-test-entitlement}
   * @param applicationId - The application id to create the entitlement for
   * @param body - The data for creating the entitlement
   * @param options - The options for creating the entitlement
   */
  createTestEntitlement(
    applicationId: Snowflake,
    body: RESTPostAPIEntitlementJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<Partial<Omit<APIEntitlement, "ends_at" | "starts_at">>>;
  /**
   * Deletes a test entitlement for an application's SKU.
   *
   * @see {@link https://discord.com/developers/docs/resources/entitlement#delete-test-entitlement}
   * @param applicationId - The application id to delete the entitlement for
   * @param entitlementId - The entitlement id to delete
   * @param options - The options for deleting the entitlement
   */
  deleteTestEntitlement(
    applicationId: Snowflake,
    entitlementId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Marks a given entitlement for the user as consumed. Only available for One-Time Purchase consumable SKUs.
   *
   * @see {@link https://discord.com/developers/docs/resources/entitlement#consume-an-entitlement}
   * @param applicationId - The application id to consume the entitlement for
   * @param entitlementId - The entitlement id to consume
   * @param options - The options for consuming the entitlement
   */
  consumeEntitlement(
    applicationId: Snowflake,
    entitlementId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
}

interface OAuth2Api {
  /**
   * Creates an OAuth2 authorization URL given the options
   *
   * @see {@link https://discord.com/developers/docs/topics/oauth2#authorization-code-grant-authorization-url-example}
   * @param options - The options for creating the authorization URL
   */
  generateAuthorizationURL(options: RESTOAuth2AuthorizationQuery): string;
  /**
   * Performs an OAuth2 token exchange, giving you an access token
   *
   * @see {@link https://discord.com/developers/docs/topics/oauth2#authorization-code-grant-access-token-exchange-example}
   * @param body - The body of the token exchange request
   * @param options - The options for the token exchange request
   */
  tokenExchange(
    body: RESTPostOAuth2AccessTokenURLEncodedData,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPostOAuth2AccessTokenResult>;
  /**
   * Refreshes an OAuth2 access token, giving you a new one
   *
   * @see {@link https://discord.com/developers/docs/topics/oauth2#authorization-code-grant-refresh-token-exchange-example}
   * @param body - The options for the refresh token request
   * @param options - The options for the refresh token request
   */
  refreshToken(
    body: RESTPostOAuth2RefreshTokenURLEncodedData,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPostOAuth2AccessTokenResult>;
  /**
   * Fetches the bearer token for the current application
   *
   * @remarks
   * This is primarily used for testing purposes
   * @see {@link https://discord.com/developers/docs/topics/oauth2#client-credentials-grant}
   * @param body - The options for the client credentials grant request
   * @param options - The options for the client credentials grant request
   */
  getToken(
    body: RESTPostOAuth2ClientCredentialsURLEncodedData,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPostOAuth2ClientCredentialsResult>;
  /**
   * Fetches the current bot's application information
   *
   * @see {@link https://discord.com/developers/docs/topics/oauth2#get-current-bot-application-information}
   * @param options - The options for the current bot application information request
   */
  getCurrentBotApplicationInformation(
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplication>;
  /**
   * Fetches the current authorization information
   *
   * @see {@link https://discord.com/developers/docs/topics/oauth2#get-current-authorization-information}
   * @param options - The options for the current authorization information request
   */
  getCurrentAuthorizationInformation(
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIOAuth2CurrentAuthorizationResult>;
  /**
   * Revokes an OAuth2 token
   *
   * @see {@link https://discord.com/developers/docs/topics/oauth2#authorization-code-grant-token-revocation-example}
   * @param applicationId - The application id
   * @param applicationSecret - The application secret
   * @param body - The body of the token revocation request
   * @param options - The options for the token revocation request
   */
  revokeToken(
    applicationId: Snowflake,
    applicationSecret: string,
    body: RESTPostOAuth2TokenRevocationQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
}

interface PollApi {
  /**
   * Gets the list of users that voted for a specific answer in a poll
   *
   * @see {@link https://discord.com/developers/docs/resources/poll#get-answer-voters}
   * @param channelId - The id of the channel containing the message
   * @param messageId - The id of the message containing the poll
   * @param answerId - The id of the answer to get voters for
   * @param query - The query for getting the list of voters
   * @param options - The options for getting the list of voters
   */
  getAnswerVoters(
    channelId: Snowflake,
    messageId: Snowflake,
    answerId: number,
    query?: RESTGetAPIPollAnswerVotersQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIPollAnswerVotersResult>;
  /**
   * Immediately expires (i.e. ends) a poll
   *
   * @see {@link https://discord.com/developers/docs/resources/poll#expire-poll}
   * @param channelId - The id of the channel containing the message
   * @param messageId - The id of the message containing the poll
   * @param options - The options for expiring the poll
   */
  expirePoll(
    channelId: Snowflake,
    messageId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIMessage>;
}

interface RoleConnectionsApi {
  /**
   * Gets the role connection metadata records for the application
   *
   * @see {@link https://discord.com/developers/docs/resources/application-role-connection-metadata#get-application-role-connection-metadata-records}
   * @param applicationId - The id of the application to get role connection metadata records for
   * @param options - The options for fetching the role connection metadata records
   */
  getMetadataRecords(
    applicationId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIApplicationRoleConnectionMetadataResult>;
  /**
   * Updates the role connection metadata records for the application
   *
   * @see {@link https://discord.com/developers/docs/resources/application-role-connection-metadata#update-application-role-connection-metadata-records}
   * @param applicationId - The id of the application to update role connection metadata records for
   * @param body - The new role connection metadata records
   * @param options - The options for updating the role connection metadata records
   */
  updateMetadataRecords(
    applicationId: Snowflake,
    body: RESTPutAPIApplicationRoleConnectionMetadataJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPutAPIApplicationRoleConnectionMetadataResult>;
}

interface SoundboardSoundsApi {
  /**
   * Fetches all the soundboard default sounds.
   *
   * @see {@link https://discord.com/developers/docs/resources/soundboard#list-default-soundboard-sounds}
   * @param options - The options for fetching the soundboard default sounds.
   */
  getSoundboardDefaultSounds(
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPISoundboardDefaultSoundsResult>;
}

interface StageInstancesApi {
  /**
   * Creates a new stage instance
   *
   * @see {@link https://discord.com/developers/docs/resources/stage-instance#create-stage-instance}
   * @param body - The data for creating the new stage instance
   * @param options - The options for creating the new stage instance
   */
  create(
    body: RESTPostAPIStageInstanceJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIStageInstance>;
  /**
   * Fetches a stage instance
   *
   * @see {@link https://discord.com/developers/docs/resources/stage-instance#get-stage-instance}
   * @param channelId - The id of the channel
   * @param options - The options for fetching the stage instance
   */
  get(channelId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIStageInstance>;
  /**
   * Edits a stage instance
   *
   * @see {@link https://discord.com/developers/docs/resources/stage-instance#modify-stage-instance}
   * @param channelId - The id of the channel
   * @param body - The new stage instance data
   * @param options - The options for editing the stage instance
   */
  edit(
    channelId: Snowflake,
    body: RESTPatchAPIStageInstanceJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIStageInstance>;
  /**
   * Deletes a stage instance
   *
   * @see {@link https://discord.com/developers/docs/resources/stage-instance#delete-stage-instance}
   * @param channelId - The id of the channel
   * @param options - The options for deleting the stage instance
   */
  delete(channelId: Snowflake, options?: Pick<RestOptions, "reason" | "signal">): Promise<void>;
}

interface StickersApi {
  /**
   * Fetches a sticker pack
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#get-sticker-pack}
   * @param packId - The id of the sticker pack
   * @param options - The options for fetching the sticker pack
   */
  getStickerPack(packId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIStickerPack>;
  /**
   * Fetches all of the sticker packs
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#list-sticker-packs}
   * @param options - The options for fetching the sticker packs
   */
  getStickers(options?: Pick<RestOptions, "signal">): Promise<RESTGetStickerPacksResult>;
  /**
   * Fetches a sticker
   *
   * @see {@link https://discord.com/developers/docs/resources/sticker#get-sticker}
   * @param stickerId - The id of the sticker
   * @param options - The options for fetching the sticker
   */
  get(stickerId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APISticker>;
}

interface ThreadsApi {
  /**
   * Adds the current user to a thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#join-thread}
   * @param threadId - The id of the thread to join
   * @param options - The options for joining the thread
   */
  join(threadId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<void>;
  /**
   * Adds a member to a thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#add-thread-member}
   * @param threadId - The id of the thread to add the member to
   * @param userId - The id of the user to add to the thread
   * @param options - The options for adding the member to the thread
   */
  addMember(
    threadId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Removes the current user from a thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#leave-thread}
   * @param threadId - The id of the thread to leave
   * @param options - The options for leaving the thread
   */
  leave(threadId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<void>;
  /**
   * Removes a member from a thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#remove-thread-member}
   * @param threadId - The id of the thread to remove the member from
   * @param userId - The id of the user to remove from the thread
   * @param options - The options for removing the member from the thread
   */
  removeMember(
    threadId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Fetches a member of a thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#get-thread-member}
   * @param threadId - The id of the thread to fetch the member from
   * @param userId - The id of the user
   * @param query - The query for fetching the member
   * @param options - The options for fetching the member
   */
  getMember(
    threadId: Snowflake,
    userId: Snowflake,
    query: RESTGetAPIChannelThreadMemberQuery & {
      with_member: true;
    },
    options?: Pick<RestOptions, "signal">,
  ): Promise<
    Required<Pick<RESTGetAPIChannelThreadMemberResult, "member">> &
      RESTGetAPIChannelThreadMemberResult
  >;
  /**
   * Fetches a member of a thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#get-thread-member}
   * @param threadId - The id of the thread to fetch the member from
   * @param userId - The id of the user
   * @param query - The query for fetching the member
   * @param options - The options for fetching the member
   */
  getMember(
    threadId: Snowflake,
    userId: Snowflake,
    query?: RESTGetAPIChannelThreadMemberQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelThreadMemberResult>;
  /**
   * Fetches all members of a thread
   *
   * @see {@link https://discord.com/developers/docs/resources/channel#list-thread-members}
   * @param threadId - The id of the thread to fetch the members from
   * @param options - The options for fetching the members
   */
  getAllMembers(
    threadId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPIChannelThreadMembersResult>;
}

interface UsersApi {
  /**
   * Fetches a user by their id
   *
   * @see {@link https://discord.com/developers/docs/resources/user#get-user}
   * @param userId - The id of the user to fetch
   * @param options - The options for fetching the user
   */
  get(userId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIUser>;
  /**
   * Returns the user object of the requester's account
   *
   * @see {@link https://discord.com/developers/docs/resources/user#get-current-user}
   * @param options - The options for fetching the current user
   */
  getCurrent(options?: Pick<RestOptions, "signal">): Promise<APIUser>;
  /**
   * Returns a list of partial guild objects the current user is a member of
   *
   * @see {@link https://discord.com/developers/docs/resources/user#get-current-user-guilds}
   * @param query - The query options for fetching the current user's guilds
   * @param options - The options for fetching the guilds
   */
  getGuilds(
    query?: RESTGetAPICurrentUserGuildsQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPICurrentUserGuildsResult>;
  /**
   * Leaves the guild with the given id
   *
   * @see {@link https://discord.com/developers/docs/resources/user#leave-guild}
   * @param guildId - The id of the guild
   * @param options - The options for leaving the guild
   */
  leaveGuild(guildId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<void>;
  /**
   * Edits the current user
   *
   * @see {@link https://discord.com/developers/docs/resources/user#modify-current-user}
   * @param body - The new data for the current user
   * @param options - The options for editing the user
   */
  edit(
    body: RESTPatchAPICurrentUserJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIUser>;
  /**
   * Fetches the guild member for the current user
   *
   * @see {@link https://discord.com/developers/docs/resources/user#get-current-user-guild-member}
   * @param guildId - The id of the guild
   * @param options - The options for fetching the guild member
   */
  getGuildMember(
    guildId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIGuildMember>;
  /**
   * Edits the guild member for the current user
   *
   * @see {@link https://discord.com/developers/docs/resources/guild#modify-current-member}
   * @param guildId - The id of the guild
   * @param body - The new data for the guild member
   * @param options - The options for editing the guild member
   */
  editCurrentGuildMember(
    guildId: Snowflake,
    body?: RESTPatchAPICurrentGuildMemberJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<APIGuildMember>;
  /**
   * Opens a new DM channel with a user
   *
   * @see {@link https://discord.com/developers/docs/resources/user#create-dm}
   * @param userId - The id of the user to open a DM channel with
   * @param options - The options for opening the DM
   */
  createDM(userId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIDMChannel>;
  /**
   * Gets the current user's connections
   *
   * @see {@link https://discord.com/developers/docs/resources/user#get-user-connections}
   * @param options - The options for fetching the user's connections
   */
  getConnections(
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTGetAPICurrentUserConnectionsResult>;
  /**
   * Gets the current user's active application role connection
   *
   * @see {@link https://docs.discord.com/developers/resources/user#get-current-user-application-role-connection}
   * @param applicationId - The id of the application
   * @param options - The options for fetching the role connections
   */
  getApplicationRoleConnection(
    applicationId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationRoleConnection>;
  /**
   * Updates the current user's application role connection
   *
   * @see {@link https://docs.discord.com/developers/resources/user#update-current-user-application-role-connection}
   * @param applicationId - The id of the application
   * @param body - The data for updating the application role connection
   * @param options - The options for updating the application role connection
   */
  updateApplicationRoleConnection(
    applicationId: Snowflake,
    body: RESTPutAPICurrentUserApplicationRoleConnectionJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIApplicationRoleConnection>;
  /**
   * Deletes the current user's application role connection
   *
   * @see {@link https://docs.discord.com/developers/resources/user#delete-current-user-application-role-connection}
   * @param applicationId - The id of the application
   * @param options - The options for deleting the application role connection
   */
  deleteApplicationRoleConnection(
    applicationId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
}

interface VoiceApi {
  /**
   * Fetches all voice regions
   *
   * @see {@link https://discord.com/developers/docs/resources/voice#list-voice-regions}
   * @param options - The options for fetching the voice regions
   */
  getVoiceRegions(options?: Pick<RestOptions, "signal">): Promise<RESTGetAPIVoiceRegionsResult>;
  /**
   * Fetches voice state of a user by their id
   *
   * @see {@link https://discord.com/developers/docs/resources/voice#get-user-voice-state}
   * @param options - The options for fetching user voice state
   */
  getUserVoiceState(
    guildId: Snowflake,
    userId: Snowflake,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIVoiceState>;
  /**
   * Fetches the current user's voice state
   *
   * @see {@link https://discord.com/developers/docs/resources/voice#get-current-user-voice-state}
   * @param options - The options for fetching user voice state
   */
  getVoiceState(guildId: Snowflake, options?: Pick<RestOptions, "signal">): Promise<APIVoiceState>;
  /**
   * Edits a user's voice state in a guild
   *
   * @see {@link https://discord.com/developers/docs/resources/voice#modify-user-voice-state}
   * @param guildId - The id of the guild to edit the current user's voice state in
   * @param userId - The id of the user to edit the voice state for
   * @param body - The data for editing the voice state
   * @param options - The options for editing the voice state
   */
  editUserVoiceState(
    guildId: Snowflake,
    userId: Snowflake,
    body: RESTPatchAPIGuildVoiceStateUserJSONBody,
    options?: Pick<RestOptions, "reason" | "signal">,
  ): Promise<undefined>;
  /**
   * Edits the voice state for the current user
   *
   * @see {@link https://discord.com/developers/docs/resources/voice#modify-current-user-voice-state}
   * @param guildId - The id of the guild
   * @param body - The data for editing the voice state
   * @param options - The options for editing the voice state
   */
  editVoiceState(
    guildId: Snowflake,
    body?: RESTPatchAPIGuildVoiceStateCurrentMemberJSONBody,
    options?: Pick<RestOptions, "signal">,
  ): Promise<undefined>;
}

interface WebhooksApi {
  /**
   * Fetches a webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#get-webhook}
   * @see {@link https://discord.com/developers/docs/resources/webhook#get-webhook-with-token}
   * @param id - The id of the webhook
   * @param options - The options for fetching the webhook
   */
  get(
    id: Snowflake,
    options?: Pick<RestOptions, "signal"> & {
      token?: string | undefined;
    },
  ): Promise<APIWebhook>;
  /**
   * Edits a webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#modify-webhook}
   * @see {@link https://discord.com/developers/docs/resources/webhook#modify-webhook-with-token}
   * @param id - The id of the webhook to edit
   * @param body - The new webhook data
   * @param options - The options for editing the webhook
   */
  edit(
    id: Snowflake,
    body: RESTPatchAPIWebhookJSONBody,
    options?: Pick<RestOptions, "reason" | "signal"> & {
      token?: string | undefined;
    },
  ): Promise<APIWebhook>;
  /**
   * Deletes a webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#delete-webhook}
   * @see {@link https://discord.com/developers/docs/resources/webhook#delete-webhook-with-token}
   * @param id - The id of the webhook to delete
   * @param options - The options for deleting the webhook
   */
  delete(
    id: Snowflake,
    options?: Pick<RestOptions, "reason" | "signal"> & {
      token?: string | undefined;
    },
  ): Promise<void>;
  /**
   * Executes a webhook and returns the created message
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#execute-webhook}
   * @param id - The id of the webhook
   * @param token - The token of the webhook
   * @param body - The data for executing the webhook
   * @param options - The options for executing the webhook
   */
  execute(
    id: Snowflake,
    token: string,
    body: CreateWebhookMessageOptions & {
      wait: true;
    },
    options?: Pick<RestOptions, "signal">,
  ): Promise<RESTPostAPIWebhookWithTokenWaitResult>;
  /**
   * Executes a webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#execute-webhook}
   * @param id - The id of the webhook
   * @param token - The token of the webhook
   * @param body - The data for executing the webhook
   * @param options - The options for executing the webhook
   */
  execute(
    id: Snowflake,
    token: string,
    body: CreateWebhookMessageOptions & {
      wait?: false;
    },
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Executes a slack webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#execute-slackcompatible-webhook}
   * @param id - The id of the webhook
   * @param token - The token of the webhook
   * @param body - The data for executing the webhook
   * @param query - The query options for executing the webhook
   * @param options - The options for executing the webhook
   */
  executeSlack(
    id: Snowflake,
    token: string,
    body: unknown,
    query?: RESTPostAPIWebhookWithTokenSlackQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Executes a github webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#execute-githubcompatible-webhook}
   * @param id - The id of the webhook
   * @param token - The token of the webhook
   * @param body - The data for executing the webhook
   * @param query - The options for executing the webhook
   * @param options - The options for executing the webhook
   */
  executeGitHub(
    id: Snowflake,
    token: string,
    body: unknown,
    query?: RESTPostAPIWebhookWithTokenGitHubQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
  /**
   * Fetches an associated message from a webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#get-webhook-message}
   * @param id - The id of the webhook
   * @param token - The token of the webhook
   * @param messageId - The id of the message to fetch
   * @param query - The query options for fetching the message
   * @param options - The options for fetching the message
   */
  getMessage(
    id: Snowflake,
    token: string,
    messageId: Snowflake,
    query?: RESTGetAPIWebhookWithTokenMessageQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIMessage>;
  /**
   * Edits an associated message from a webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#edit-webhook-message}
   * @param id - The id of the webhook
   * @param token - The token of the webhook
   * @param messageId - The id of the message to edit
   * @param body - The data for editing the message
   * @param options - The options for editing the message
   */
  editMessage(
    id: Snowflake,
    token: string,
    messageId: Snowflake,
    body: EditWebhookMessageOptions,
    options?: Pick<RestOptions, "signal">,
  ): Promise<APIMessage>;
  /**
   * Deletes an associated message from a webhook
   *
   * @see {@link https://discord.com/developers/docs/resources/webhook#delete-webhook-message}
   * @param id - The id of the webhook
   * @param token - The token of the webhook
   * @param messageId - The id of the message to delete
   * @param query - The options for deleting the message
   * @param options - The options for deleting the message
   */
  deleteMessage(
    id: Snowflake,
    token: string,
    messageId: Snowflake,
    query?: RESTDeleteAPIWebhookWithTokenMessageQuery,
    options?: Pick<RestOptions, "signal">,
  ): Promise<void>;
}

/** Every request that Discord's API has, except for replies to interactions. */
export interface DiscordApi {
  readonly applicationCommands: ApplicationCommandsApi;
  readonly applications: ApplicationsApi;
  readonly channels: ChannelsApi;
  readonly gateway: GatewayApi;
  readonly guilds: GuildsApi;
  readonly invites: InvitesApi;
  readonly monetization: MonetizationApi;
  readonly oauth2: OAuth2Api;
  readonly poll: PollApi;
  readonly roleConnections: RoleConnectionsApi;
  readonly soundboardSounds: SoundboardSoundsApi;
  readonly stageInstances: StageInstancesApi;
  readonly stickers: StickersApi;
  readonly threads: ThreadsApi;
  readonly users: UsersApi;
  readonly voice: VoiceApi;
  readonly webhooks: WebhooksApi;
}

/** The methods that only fill in a request. `createApi()` explains how to read them. */
export const requests: Readonly<Record<keyof DiscordApi, Readonly<Record<string, string>>>> = {
  applicationCommands: {
    createGlobalCommand: "POST /applications/:/commands =",
    getGlobalCommand: "GET /applications/:/commands/:",
    editGlobalCommand: "PATCH /applications/:/commands/: =",
    deleteGlobalCommand: "DELETE /applications/:/commands/:",
    bulkOverwriteGlobalCommands: "PUT /applications/:/commands =",
    createGuildCommand: "POST /applications/:/guilds/:/commands =",
    getGuildCommand: "GET /applications/:/guilds/:/commands/:",
    editGuildCommand: "PATCH /applications/:/guilds/:/commands/: =",
    deleteGuildCommand: "DELETE /applications/:/guilds/:/commands/:",
    bulkOverwriteGuildCommands: "PUT /applications/:/guilds/:/commands =",
    getGuildCommandPermissions: "GET /applications/:/guilds/:/commands/:/permissions",
    getGuildCommandsPermissions: "GET /applications/:/guilds/:/commands/permissions",
  },
  applications: {
    getCurrent: "GET /applications/@me",
    editCurrent: "PATCH /applications/@me =",
    getEmojis: "GET /applications/:/emojis",
    getEmoji: "GET /applications/:/emojis/:",
    createEmoji: "POST /applications/:/emojis =",
    editEmoji: "PATCH /applications/:/emojis/: =",
    deleteEmoji: "DELETE /applications/:/emojis/:",
    getActivityInstance: "GET /applications/:/activity-instances/:",
  },
  channels: {
    createMessage: "POST /channels/:/messages +",
    editMessage: "PATCH /channels/:/messages/: +",
    getMessageReactions: "GET /channels/:/messages/:/reactions/: ?",
    deleteOwnMessageReaction: "DELETE /channels/:/messages/:/reactions/:/@me",
    deleteUserMessageReaction: "DELETE /channels/:/messages/:/reactions/:/:",
    deleteAllMessageReactions: "DELETE /channels/:/messages/:/reactions",
    deleteAllMessageReactionsForEmoji: "DELETE /channels/:/messages/:/reactions/:",
    addMessageReaction: "PUT /channels/:/messages/:/reactions/:/@me",
    get: "GET /channels/:",
    edit: "PATCH /channels/: =",
    delete: "DELETE /channels/:",
    getMessages: "GET /channels/:/messages ?",
    showTyping: "POST /channels/:/typing",
    getPins: "GET /channels/:/pins",
    pinMessage: "PUT /channels/:/pins/:",
    deleteMessage: "DELETE /channels/:/messages/:",
    getMessage: "GET /channels/:/messages/:",
    crosspostMessage: "POST /channels/:/messages/:/crosspost",
    unpinMessage: "DELETE /channels/:/pins/:",
    getInvites: "GET /channels/:/invites",
    getArchivedThreads: "GET /channels/:/threads/archived/: ?",
    getJoinedPrivateArchivedThreads: "GET /channels/:/users/@me/threads/archived/private ?",
    createWebhook: "POST /channels/:/webhooks =",
    getWebhooks: "GET /channels/:/webhooks",
    editPermissionOverwrite: "PUT /channels/:/permissions/: =",
    deletePermissionOverwrite: "DELETE /channels/:/permissions/:",
    sendSoundboardSound: "POST /channels/:/send-soundboard-sound =",
    addGroupDMRecipient: "PUT /channels/:/recipients/: =",
    removeGroupDMRecipient: "DELETE /channels/:/recipients/:",
  },
  gateway: { get: "GET /gateway !", getBot: "GET /gateway/bot" },
  guilds: {
    getPreview: "GET /guilds/:/preview",
    edit: "PATCH /guilds/: =",
    addMember: "PUT /guilds/:/members/: =",
    getMembers: "GET /guilds/:/members ?",
    getChannels: "GET /guilds/:/channels",
    createChannel: "POST /guilds/:/channels =",
    setChannelPositions: "PATCH /guilds/:/channels =",
    getActiveThreads: "GET /guilds/:/threads/active",
    getMemberBan: "GET /guilds/:/bans/:",
    getMemberBans: "GET /guilds/:/bans ?",
    banUser: "PUT /guilds/:/bans/: ~",
    unbanUser: "DELETE /guilds/:/bans/:",
    bulkBanUsers: "POST /guilds/:/bulk-ban =",
    getRoles: "GET /guilds/:/roles",
    getRole: "GET /guilds/:/roles/:",
    createRole: "POST /guilds/:/roles =",
    setRolePositions: "PATCH /guilds/:/roles =",
    editRole: "PATCH /guilds/:/roles/: =",
    deleteRole: "DELETE /guilds/:/roles/:",
    getPruneCount: "GET /guilds/:/prune ?",
    beginPrune: "POST /guilds/:/prune ~",
    getVoiceRegions: "GET /guilds/:/regions",
    getInvites: "GET /guilds/:/invites",
    getIntegrations: "GET /guilds/:/integrations",
    deleteIntegration: "DELETE /guilds/:/integrations/:",
    getWidgetSettings: "GET /guilds/:/widget",
    editWidgetSettings: "PATCH /guilds/:/widget =",
    getWidget: "GET /guilds/:/widget.json",
    getVanityURL: "GET /guilds/:/vanity-url",
    getWelcomeScreen: "GET /guilds/:/welcome-screen",
    editWelcomeScreen: "PATCH /guilds/:/welcome-screen =",
    getEmojis: "GET /guilds/:/emojis",
    getEmoji: "GET /guilds/:/emojis/:",
    createEmoji: "POST /guilds/:/emojis =",
    editEmoji: "PATCH /guilds/:/emojis/: =",
    deleteEmoji: "DELETE /guilds/:/emojis/:",
    getScheduledEvents: "GET /guilds/:/scheduled-events ?",
    createScheduledEvent: "POST /guilds/:/scheduled-events =",
    getScheduledEvent: "GET /guilds/:/scheduled-events/: ?",
    editScheduledEvent: "PATCH /guilds/:/scheduled-events/: =",
    deleteScheduledEvent: "DELETE /guilds/:/scheduled-events/:",
    getScheduledEventUsers: "GET /guilds/:/scheduled-events/:/users ?",
    getTemplates: "GET /guilds/:/templates",
    syncTemplate: "PUT /guilds/:/templates/:",
    editTemplate: "PATCH /guilds/:/templates/: =",
    deleteTemplate: "DELETE /guilds/:/templates/:",
    getStickers: "GET /guilds/:/stickers",
    getSticker: "GET /guilds/:/stickers/:",
    editSticker: "PATCH /guilds/:/stickers/: =",
    deleteSticker: "DELETE /guilds/:/stickers/:",
    getAuditLogs: "GET /guilds/:/audit-logs ?",
    getAutoModerationRules: "GET /guilds/:/auto-moderation/rules",
    getAutoModerationRule: "GET /guilds/:/auto-moderation/rules/:",
    createAutoModerationRule: "POST /guilds/:/auto-moderation/rules =",
    editAutoModerationRule: "PATCH /guilds/:/auto-moderation/rules/: =",
    deleteAutoModerationRule: "DELETE /guilds/:/auto-moderation/rules/:",
    getMember: "GET /guilds/:/members/:",
    searchForMembers: "GET /guilds/:/members/search ?",
    searchForMessages: "GET /guilds/:/messages/search ?",
    editMember: "PATCH /guilds/:/members/: ~",
    removeMember: "DELETE /guilds/:/members/:",
    addRoleToMember: "PUT /guilds/:/members/:/roles/:",
    removeRoleFromMember: "DELETE /guilds/:/members/:/roles/:",
    getTemplate: "GET /guilds/templates/:",
    createTemplate: "POST /guilds/:/templates =",
    getWebhooks: "GET /guilds/:/webhooks",
    getOnboarding: "GET /guilds/:/onboarding",
    editOnboarding: "PUT /guilds/:/onboarding =",
    getSoundboardSounds: "GET /guilds/:/soundboard-sounds",
    getSoundboardSound: "GET /guilds/:/soundboard-sounds/:",
    createSoundboardSound: "POST /guilds/:/soundboard-sounds =",
    editSoundboardSound: "PATCH /guilds/:/soundboard-sounds/: =",
    deleteSoundboardSound: "DELETE /guilds/:/soundboard-sounds/:",
    editIncidentActions: "PUT /guilds/:/incident-actions =",
    getRoleMemberCounts: "GET /guilds/:/roles/member-counts",
  },
  invites: {
    get: "GET /invites/: ?",
    delete: "DELETE /invites/:",
    getTargetUsers: "GET /invites/:/target-users",
    getTargetUsersJobStatus: "GET /invites/:/target-users/job-status",
  },
  monetization: {
    getSKUs: "GET /applications/:/skus",
    getSKUSubscriptions: "GET /skus/:/subscriptions ?",
    getSKUSubscription: "GET /skus/:/subscriptions/:",
    getEntitlements: "GET /applications/:/entitlements ?",
    getEntitlement: "GET /applications/:/entitlements/:",
    createTestEntitlement: "POST /applications/:/entitlements =",
    deleteTestEntitlement: "DELETE /applications/:/entitlements/:",
    consumeEntitlement: "POST /applications/:/entitlements/:/consume",
  },
  oauth2: {
    getCurrentBotApplicationInformation: "GET /oauth2/applications/@me",
    getCurrentAuthorizationInformation: "GET /oauth2/@me",
  },
  poll: {
    getAnswerVoters: "GET /channels/:/polls/:/answers/: ?",
    expirePoll: "POST /channels/:/polls/:/expire",
  },
  roleConnections: {
    getMetadataRecords: "GET /applications/:/role-connections/metadata",
    updateMetadataRecords: "PUT /applications/:/role-connections/metadata =",
  },
  soundboardSounds: { getSoundboardDefaultSounds: "GET /soundboard-default-sounds" },
  stageInstances: {
    create: "POST /stage-instances =",
    get: "GET /stage-instances/:",
    edit: "PATCH /stage-instances/: =",
    delete: "DELETE /stage-instances/:",
  },
  stickers: {
    getStickerPack: "GET /sticker-packs/:",
    getStickers: "GET /sticker-packs",
    get: "GET /stickers/:",
  },
  threads: {
    join: "PUT /channels/:/thread-members/@me",
    addMember: "PUT /channels/:/thread-members/:",
    leave: "DELETE /channels/:/thread-members/@me",
    removeMember: "DELETE /channels/:/thread-members/:",
    getAllMembers: "GET /channels/:/thread-members",
  },
  users: {
    get: "GET /users/:",
    getCurrent: "GET /users/@me",
    getGuilds: "GET /users/@me/guilds ?",
    leaveGuild: "DELETE /users/@me/guilds/:",
    edit: "PATCH /users/@me =",
    getGuildMember: "GET /users/@me/guilds/:/member",
    editCurrentGuildMember: "PATCH /guilds/:/members/@me ~",
    getConnections: "GET /users/@me/connections",
    getApplicationRoleConnection: "GET /users/@me/applications/:/role-connection",
    updateApplicationRoleConnection: "PUT /users/@me/applications/:/role-connection =",
    deleteApplicationRoleConnection: "DELETE /users/@me/applications/:/role-connection",
  },
  voice: {
    getVoiceRegions: "GET /voice/regions",
    getUserVoiceState: "GET /guilds/:/voice-states/:",
    getVoiceState: "GET /guilds/:/voice-states/@me",
    editUserVoiceState: "PATCH /guilds/:/voice-states/: =",
    editVoiceState: "PATCH /guilds/:/voice-states/@me ~",
  },
  webhooks: {
    executeSlack: "POST /webhooks/:/:/slack !=?",
    executeGitHub: "POST /webhooks/:/:/github !=?",
    getMessage: "GET /webhooks/:/:/messages/: !?",
    deleteMessage: "DELETE /webhooks/:/:/messages/: !?",
  },
};

/** The methods that do more than that. */
export interface IrregularMethods {
  applicationCommands: Pick<
    ApplicationCommandsApi,
    "getGlobalCommands" | "getGuildCommands" | "editGuildCommandPermissions"
  >;
  channels: Pick<
    ChannelsApi,
    | "bulkDeleteMessages"
    | "followAnnouncements"
    | "createInvite"
    | "createThread"
    | "createForumThread"
  >;
  guilds: Pick<GuildsApi, "get" | "getWidgetImage" | "createSticker">;
  invites: Pick<InvitesApi, "updateTargetUsers">;
  oauth2: Pick<
    OAuth2Api,
    "generateAuthorizationURL" | "tokenExchange" | "refreshToken" | "getToken" | "revokeToken"
  >;
  threads: Pick<ThreadsApi, "getMember">;
  users: Pick<UsersApi, "createDM">;
  webhooks: Pick<WebhooksApi, "get" | "edit" | "delete" | "execute" | "editMessage">;
}
