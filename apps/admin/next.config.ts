import type { NextConfig } from 'next';

const config: NextConfig = {
  // Shared code ships as raw TypeScript.
  transpilePackages: ['@xatu/shared', '@xatu/config'],
  poweredByHeader: false,
  // No generated AGENTS.md / upgrade notes in the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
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
