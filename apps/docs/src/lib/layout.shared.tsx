import { Brand } from "@/components/brand";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <Brand />,
    },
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
