import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pinned to this folder: Next otherwise walks up and finds an unrelated
  // lockfile in the home directory, then infers the wrong workspace root.
  outputFileTracingRoot: path.join(__dirname),

  eslint: {
    dirs: ["src"],
  },
};

export default nextConfig;
