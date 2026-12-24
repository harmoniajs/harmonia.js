import type { HarmoniaModule } from "harmonia.js";

export declare const economy: HarmoniaModule;
export declare function giveCoins(userId: string): Promise<string>;
export declare function startRound(): string;
