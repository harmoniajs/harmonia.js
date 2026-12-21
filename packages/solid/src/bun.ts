import type { BunPlugin } from "bun";
import { compile } from "./compiler.js";

/**
 * Compiles JSX for `Bun.build`. To run files directly, preload `@harmonia.js/solid/preload`
 * instead.
 *
 * @returns The plugin.
 *
 * @example
 * ```ts
 * import { solid } from "@harmonia.js/solid/bun";
 *
 * await Bun.build({ entrypoints: ["src/bot.tsx"], target: "bun", plugins: [solid()] });
 * ```
 */
export function solid(): BunPlugin {
  return {
    name: "harmonia-solid",
    setup(build) {
      // Bun selects Solid's non-reactive server build. Scope the override to Solid itself.
      const server = /[/\\]solid-js[/\\]dist[/\\]server(\.dev|\.observe)?\.js$/;
      build.onLoad({ filter: server }, async ({ path }) => ({
        contents: await Bun.file(
          path.replace(/server(\.dev|\.observe)?\.js$/, "solid$1.js"),
        ).text(),
        loader: "js",
      }));
      build.onLoad({ filter: /\.[jt]sx$/ }, async ({ path }) => ({
        contents: compile(await Bun.file(path).text(), path),
        loader: path.endsWith(".tsx") ? "ts" : "js",
      }));
    },
  };
}
