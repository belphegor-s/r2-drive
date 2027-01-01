import { buildCsp } from './lib/csp.mjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // /docs/api reads this file when it renders, and public/ is not in the function bundle.
  outputFileTracingIncludes: { '/docs/api': ['./public/r2-upload.sh'] },
  async headers() {
    return [
      {
        // Everything that is not a page. Pages get a nonce policy in middleware.js,
        // whose matcher must stay the exact complement of this.
        source: '/(api/.*|_next/.*|.*\\.[^/]*)',
        headers: [{ key: 'Content-Security-Policy', value: buildCsp() }],
      },
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
