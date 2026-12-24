import type { BoundMake } from "harmonia.js";
import type { HttpEnv } from "harmonia.js/http";

export { createHandler } from "harmonia.js/http";
export { default as reminders } from "../feedback.ts";

export declare const make: BoundMake;
export declare const state: any;
export declare function pickQuestion(): string;
export declare function sendMessage(env: HttpEnv, channel: string, text: string): Promise<void>;
