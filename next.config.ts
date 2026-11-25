import type { NextConfig } from "next";

const staticDemo = process.env.STATIC_DEMO === "1";
const basePath = process.env.STATIC_BASE_PATH ?? "/postings-search";

const staticConfig: NextConfig = {
  output: "export",
  basePath,
  pageExtensions: ["static.tsx"],
  distDir: "out",
  trailingSlash: true,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

const config: NextConfig = staticDemo ? staticConfig : {};

export default config;
