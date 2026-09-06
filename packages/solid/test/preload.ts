import { plugin } from "bun";
import { transformAsync } from "@babel/core";

plugin({
  name: "harmonia-solid-test-compiler",
  setup(build) {
    build.onResolve({ filter: /^harmonia\.js(?:\/|$)/ }, ({ path }) => ({
      path: `${import.meta.dir}/../../harmonia/src/${path === "harmonia.js" ? "index" : path.slice("harmonia.js/".length)}.ts`,
    }));
    build.onLoad({ filter: /packages\/solid\/.*\.tsx$/ }, async ({ path }) => {
      const source = await Bun.file(path).text();
      const result = await transformAsync(source, {
        filename: path,
        babelrc: false,
        configFile: false,
        presets: [
          [
            "babel-preset-solid",
            { generate: "universal", moduleName: `${import.meta.dir}/../src/index.ts` },
          ],
          ["@babel/preset-typescript", { allExtensions: true, isTSX: true }],
        ],
      });
      if (!result?.code) throw new Error(`Could not compile ${path}`);
      return { contents: result.code, loader: "js" };
    });
  },
});
