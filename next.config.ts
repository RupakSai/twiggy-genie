import type { NextConfig } from 'next';
const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  distDir: process.env.TWIGGY_NEXT_DIST_DIR ?? '.next',
  serverExternalPackages: ['@prisma/client'],
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ] }];
  },
};
export default config;
