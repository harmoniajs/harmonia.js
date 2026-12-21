import { resolve } from "node:path";
import { plugin } from "bun";
import "../src/preload.js";

plugin({
  name: "harmonia-workspace",
  setup(build) {
    build.onResolve({ filter: /^harmonia\.js(?:\/|$)/ }, ({ path }) => ({
      path: resolve(
        import.meta.dir,
        "../../harmonia/src",
        `${path.split("/").slice(1).join("/") || "index"}.ts`,
      ),
    }));
    build.onResolve({ filter: /^@harmonia\.js\/solid(\/runtime)?$/ }, ({ path }) => ({
      path: resolve(
        import.meta.dir,
        "../src",
        `${path.endsWith("/runtime") ? "runtime" : "index"}.ts`,
      ),
    }));
  },
});
