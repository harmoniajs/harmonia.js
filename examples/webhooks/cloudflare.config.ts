import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "harmonia-webhooks",
    compatibilityDate: "2026-12-25",
    entrypoint,
    observability: { enabled: true },
    env: {
      DISCORD_PUBLIC_KEY: bindings.text(""),
    },
  },
});
