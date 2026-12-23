import type { BoundMake } from "harmonia.js";

export declare const make: BoundMake;
export declare function cancelOrder(orderId: string): Promise<string>;
export declare function run(): string;
