import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'thespacedevs-prod.nyc3.digitaloceanspaces.com' },
      { protocol: 'https', hostname: 'spacelaunchnow-prod-east.nyc3.digitaloceanspaces.com' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
    ],
  },
  // Keep Mongoose out of the server bundle (loaded from node_modules at
  // runtime). This was `experimental.serverComponentsExternalPackages` before
  // Next 15 renamed it; under the old name it was silently ignored.
  serverExternalPackages: ['mongoose'],
};

export default nextConfig;
