import type { NextConfig } from "next";

// The app is a static site: every page renders in the browser and talks to the FastAPI
// server with the user's Supabase token. Cloudflare serves the files from `out/`.
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  typedRoutes: true,
};

export default config;
