import type { NextConfig } from 'next';

const API = process.env.API_URL ?? 'http://127.0.0.1:3200';

const config: NextConfig = {
  transpilePackages: ['@parity/pricing'],
  devIndicators: false,
  // The browser only ever talks to this site, so the sign-in cookie never leaves it.
  rewrites: async () => [{ source: '/api/:path*', destination: `${API}/api/:path*` }],
};
export default config;
