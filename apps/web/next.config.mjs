import { fileURLToPath } from 'node:url';

// One .env for the whole repo (root). Server-only values; nothing here is exposed to the browser
// because none of them starts with NEXT_PUBLIC_.
try {
  process.loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url)));
} catch {
  // No root .env (e.g. hosted): values come from the host's environment settings.
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@steady/core'],
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
