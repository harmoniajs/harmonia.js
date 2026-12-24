import type { button, command, HarmoniaModule } from "harmonia.js";

export declare const ban: ReturnType<typeof command>;
export declare const kick: ReturnType<typeof command>;
export declare const undo: ReturnType<typeof button>;
export declare const admin: HarmoniaModule;
export declare const banned: Set<string>;
export declare function hasSubscription(userId: string): Promise<boolean>;
