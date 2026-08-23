import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Default server action body limit is 1MB — raised to allow uploaded
    // Word/PDF documents up to the 10MB cap enforced in uploadStageDocument.
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
};

export default nextConfig;
