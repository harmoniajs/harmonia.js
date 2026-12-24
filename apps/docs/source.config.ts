import { createShikiHighlighter } from "fumadocs-core/highlight/shiki";
import { rehypeCodeFromHighlighter } from "fumadocs-core/mdx-plugins/rehype-code.core";
import { defineConfig } from "fumadocs-mdx/config";
import { createHighlighter } from "shiki";

// Fumadocs' own highlighter colors every key and bracket blue.
const shiki = createShikiHighlighter(() => createHighlighter({ themes: [], langs: [] }), {
  themes: { light: "github-light", dark: "github-dark" },
  defaultColor: false,
});

export default defineConfig({
  mdxOptions: {
    rehypeCodeOptions: false,
    rehypePlugins: (plugins) => [
      () => rehypeCodeFromHighlighter(({ transformers }) => shiki.override({ transformers })),
      ...plugins,
    ],
  },
});
