import { command, defineModule } from "harmonia.js";

export { expect } from "bun:test";
export { task } from "harmonia.js";
export { testBot } from "harmonia.js/testing";
export { i18n, t } from "../i18n.ts";

const buy = command({ name: "buy", description: "Buy apples", run: () => "Sold out." });

export const shop = defineModule({ commands: [buy] });
