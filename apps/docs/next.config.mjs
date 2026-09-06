import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/** @type {import("next").NextConfig} */
const config = {
  output: "export",
  productionBrowserSourceMaps: Boolean(process.env.POSTHOG_CLI_API_KEY),
  reactStrictMode: true,
  trailingSlash: true,
};

export default withMDX(config);
