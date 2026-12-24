import { docsLlms } from "@/lib/source";

export const revalidate = false;
export const dynamicParams = false;

export async function GET(_: Request, { params }: RouteContext<"/llms.mdx/[...path]">) {
  const { path } = await params;
  return (await docsLlms.serve(`/${path.join("/")}`))!;
}

export async function generateStaticParams() {
  const files = await docsLlms.files();
  return files
    .filter((file) => file.endsWith(".md"))
    .map((file) => ({ path: file.slice(1).split("/") }));
}
