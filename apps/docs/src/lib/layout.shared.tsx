import { Brand } from "@/components/brand";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <Brand />,
    },
    githubUrl: "https://github.com/harmoniajs/harmonia.js",
    links: [
      {
        text: "Documentation",
        url: "/docs/",
        active: "nested-url",
      },
      {
        text: "npm",
        url: "https://www.npmjs.com/package/harmonia.js",
        external: true,
      },
    ],
  };
}
