import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      { source: "/home", destination: "/home.html" },
      { source: "/schedule", destination: "/schedule.html" },
      { source: "/joykeyhub", destination: "/joykeyhub.html" },
    ];
  },
};

export default nextConfig;
