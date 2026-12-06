import type { NextConfig } from "next";
import pkg from "./package.json";

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Shown in Settings so you can tell which release an installed copy is running.
  env: { APP_VERSION: pkg.version },
  async redirects() {
    // The settings page of the first version.
    return [{ source: "/lineSetup", destination: "/settings", permanent: true }];
  },
  async headers() {
    return [
      {
        // Always fetch the newest service worker so notification fixes roll out immediately.
        source: "/service-worker.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
