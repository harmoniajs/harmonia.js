import workersLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [cloudflare()],
  lint: {
    extends: [workersLint],
    env: workersLint.env,
    ignorePatterns: workersLint.ignorePatterns,
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        files: ["cloudflare.config.ts"],
        rules: { "import/no-namespace": "off" },
      },
    ],
  },
});
