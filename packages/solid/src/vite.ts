import { compile } from "./compiler.js";

interface Resolved {
  id: string;
}

interface ResolveOptions {
  skipSelf?: boolean;
}

interface PluginContext {
  resolve(source: string, importer?: string, options?: ResolveOptions): Promise<Resolved | null>;
}

/**
 * Compiles Discord JSX and selects Solid's reactive runtime in Vite, including Cloudflare Workers.
 * It also works as a Rollup or Rolldown plugin.
 *
 * @returns A plugin for `plugins`.
 * @example
 * ```ts
 * import { cloudflare } from "@cloudflare/vite-plugin";
 * import { solid } from "@harmonia.js/solid/vite";
 * import { defineConfig } from "vite";
 *
 * export default defineConfig({ plugins: [solid(), cloudflare()] });
 * ```
 */
export function solid() {
  return {
    name: "harmonia-solid",
    enforce: "pre" as const,
    // Vite's dependency optimizer would bundle Solid's server build without asking resolveId.
    configEnvironment: () => ({
      optimizeDeps: {
        exclude: ["solid-js", "@harmonia.js/solid"],
        include: ["@harmonia.js/solid > discord-api-types/v10"],
      },
    }),
    async resolveId(
      this: PluginContext,
      source: string,
      importer?: string,
      options?: ResolveOptions,
    ) {
      if (source !== "solid-js") return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved && resolved.id.replace(/server(\.dev|\.observe)?\.js/, "solid$1.js");
    },
    transform(code: string, id: string) {
      const [path = id] = id.split("?");
      return /\.[jt]sx$/.test(path) ? { code: compile(code, path), map: null } : null;
    },
  };
}
