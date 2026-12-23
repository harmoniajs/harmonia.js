import type { DurableOptions, DurableView } from "@harmonia.js/solid";
import type { Harmonia, StandardSchemaV1 } from "harmonia.js";
import type { HttpEnv, HttpHandler } from "harmonia.js/http";

// The page calls `views.get()` on a Gateway app and `views.with()` on an HTTP one.
export declare const app: { views: Harmonia["views"] & HttpHandler["views"] };
export declare const env: HttpEnv;

export declare const order: DurableView<{ status: "packing" | "shipped" }>;
export declare const orderId: string;
export declare const viewId: string;
export declare const db: {
  orders: { update(id: string, data: { viewId: string }): Promise<void> };
};

export declare const state: StandardSchemaV1<{ count: number }>;
export declare const render: DurableOptions<{ count: number }>["render"];
