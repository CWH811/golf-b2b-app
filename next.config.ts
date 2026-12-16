import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/security-headers";

// PWA/offline support is implemented via a hand-written service worker
// (public/sw.js, registered manually in app/layout.tsx) rather than
// next-pwa/workbox: next-pwa only wires in via a webpack plugin, which this
// Turbopack build never invokes, so it was already inert dead weight here
// (and the sole source of several unmaintained-dependency vulnerabilities).
const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: {},
  // Security headers on every route (see lib/security-headers
  // for the policy and the CSP report-only rationale).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
