// The Content-Security-Policy, shared by middleware.js (pages) and
// next.config.mjs (everything else). `.mjs` so the config can import it natively.

const HOSTS = 'storage.procd.cc *.r2.cloudflarestorage.com';

/**
 * With a nonce: the policy for a page. Next reads the nonce from the request's CSP
 * header and puts it on its own scripts; `strict-dynamic` lets those load chunks.
 *
 * Without one: API responses and static files. No script may run, which also covers
 * user files served from our origin. WebAssembly is allowed because the pdf.js
 * worker is governed by its own response header and decodes JPEG 2000 with it.
 */
export function buildCsp({ nonce, dev = false } = {}) {
  const script = nonce
    ? `'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}` // React's dev build needs eval
    : "'wasm-unsafe-eval'";

  return [
    "default-src 'self'",
    `script-src ${script}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${HOSTS}`,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    `connect-src 'self' ${HOSTS} https://vitals.vercel-insights.com`,
    `frame-src 'self' ${HOSTS} docs.google.com`,
    `media-src 'self' ${HOSTS}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}
