import { getMDXComponents } from "@/components/mdx";
import { source } from "@/lib/source";
import { Card } from "fumadocs-ui/components/card";
import { createRelativeLink } from "fumadocs-ui/mdx";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

type PageProperties = {
  params: Promise<{ slug?: string[] }>;
};

export default async function Page({ params }: PageProperties) {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();

  const { body: Content, toc } = await page.data.load();

  return (
    <DocsPage toc={toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <Content
          components={getMDXComponents({
            a: createRelativeLink(source, page),
            Card: ({ href = "", ...props }) => (
              <Card {...props} href={source.resolveHref(href, page)} />
            ),
          })}
        />
      </DocsBody>
    </DocsPage>
  );
}

export function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata({ params }: PageProperties): Promise<Metadata> {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();

  return {
    title: page.data.title,
    description: page.data.description,
  };
}
