import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Shared code ships as raw TypeScript.
  transpilePackages: ['@xatu/shared', '@xatu/config'],
  // The Docker image runs a self-contained server; laptops and `next start` don't need it.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? {
        output: 'standalone' as const,
        outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
      }
    : {}),
  poweredByHeader: false,
  // No generated AGENTS.md / upgrade notes in the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // HTTPS only, for a year. Browsers ignore this on http://localhost.
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

export default config;
