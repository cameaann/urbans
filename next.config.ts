import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // A Place image is sent through a server action (issue #11). The browser reduces it
      // before sending, so it is usually well under 1 MB; the server takes up to 4 MB
      // (PLACE_IMAGE_MAX_UPLOAD_BYTES), under Vercel's 4.5 MB limit on a request body.
      bodySizeLimit: '4.5mb',
    },
  },
};

export default nextConfig;
