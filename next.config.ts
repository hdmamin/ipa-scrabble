import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: the whole game ships as plain files (out/), deployable to
  // GitHub Pages / Cloudflare Pages / Netlify with zero server infrastructure.
  output: "export",

  // Set NEXT_PUBLIC_BASE_PATH=/ipa-scrabble at build time when deploying to
  // a GitHub *project* page (user.github.io/ipa-scrabble). Leave unset for
  // root-path hosting (Cloudflare Pages, Netlify, user.github.io).
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  assetPrefix: process.env.NEXT_PUBLIC_BASE_PATH || undefined,

  images: {
    unoptimized: true, // static export can't use the image optimizer
  },

  reactStrictMode: false,

  // Dev server only: allow LAN-IP access during development (the warning is
  // irrelevant for the static export that actually ships).
  allowedDevOrigins: ["10.0.0.176", "localhost:3000"],
};

export default nextConfig;