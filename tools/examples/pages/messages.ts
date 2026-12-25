import type { ViewMountOptions, ViewResponse } from "harmonia.js/integrations";
import type { Api, Bot, ButtonDefinition, Harmonia } from "harmonia.js";
import type { ChatInputCommandInteraction } from "discord.js";

export { messageCommand, task } from "harmonia.js";

export declare const api: Api;
export declare const app: Harmonia;
export declare const bot: Bot;
export declare const interaction: ChatInputCommandInteraction;
export declare const channelId: string;
export declare const forumId: string;
export declare const newsChannel: string;
export declare const rate: ButtonDefinition;
export declare const userId: string;
export declare function poll(state: { votes: number }): ViewResponse;
export declare function ticket(state: { open: boolean }, access: ViewMountOptions): ViewResponse;
