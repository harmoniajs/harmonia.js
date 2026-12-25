import type { Api, Harmonia } from "harmonia.js";

export { messageCommand } from "harmonia.js";
export { RESTJSONErrorCodes } from "harmonia.js/enums";
export { createHandler } from "harmonia.js/http";
export { default as shop } from "../feedback.ts";

export declare const api: Api;
export declare const app: Harmonia;
export declare const guildId: string;
export declare const channelId: string;
export declare const messageId: string;
export declare const userId: string;
export declare const vipRole: string;
