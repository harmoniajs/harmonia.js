import { createMDX } from "fumadocs-mdx/next";

process.env.NEXT_TELEMETRY_DISABLED = "1";

const withMDX = createMDX();

/** @type {import("next").NextConfig} */
const config = {
  output: "export",
  reactStrictMode: true,
  trailingSlash: true,
};

export default withMDX(config);
