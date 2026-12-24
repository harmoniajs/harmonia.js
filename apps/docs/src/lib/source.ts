import { llms, loader } from "fumadocs-core/source";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: pageSchema,
  },
  meta: {
    schema: metaSchema,
  },
});

export const source = loader(docs.toFumadocsSource(), { baseUrl: "/docs" });

const site = "https://harmonia.js.org";

/** The guides as Markdown for coding agents, listed in `/llms.txt` and together in `/llms-full.txt`. */
export const docsLlms = llms(source, {
  async renderPage(page) {
    const text = await page.data.getText("processed");
    // Guides link to each other's MDX files, which aren't on the site.
    const body = text.replace(
      /(?<=\]\(<?|href=")\.[^"#\s]*?\.mdx/g,
      (file) => `${site}/llms.mdx${source.resolveHref(file, page)}.md`,
    );
    return `# ${page.data.title} (${site}${page.url}/)\n\n${page.data.description}\n\n${body}\n`;
  },
  // A static Next.js site can't serve /docs/quickstart.md next to the /docs/quickstart page.
  renderUrl: ({ url }) => `${site}/llms.mdx${url}`,
});
