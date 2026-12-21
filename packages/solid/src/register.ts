import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile } from "./compiler.js";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "solid-js" || specifier.startsWith("solid-js/")) {
      return next(specifier, { ...context, conditions: ["browser", ...context.conditions] });
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith("file:") || !/\.[jt]sx$/.test(url)) return next(url, context);
    const path = fileURLToPath(url);
    return {
      format: path.endsWith(".tsx") ? "module-typescript" : "module",
      source: compile(readFileSync(path, "utf8"), path),
      shortCircuit: true,
    };
  },
});
