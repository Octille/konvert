import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stops Next picking a parent folder's lockfile as the workspace root
  outputFileTracingRoot: __dirname,
  // Lets a second copy run without disturbing the dev server
  distDir: process.env.KONVERT_DIST || ".next",
  // Only present in Vercel's builds (scripts/fetch-binaries.mjs)
  outputFileTracingIncludes: {
    "/api/download": ["./bin/yt-dlp"],
    "/api/download/prepare": ["./bin/*"],
  },
  // Both tools now live on the home page
  async redirects() {
    return ["/convert", "/download"].map((source) => ({
      source,
      destination: "/",
      permanent: false,
    }));
  },
};

export default nextConfig;
