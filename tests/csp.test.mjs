import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildCsp } from '../lib/csp.mjs';
import nextConfig from '../next.config.mjs';

const scriptSrc = (csp) => csp.split('; ').find((d) => d.startsWith('script-src'));

test('page policy trusts only the nonce', () => {
  assert.equal(scriptSrc(buildCsp({ nonce: 'abc' })), "script-src 'self' 'nonce-abc' 'strict-dynamic'");
});

test('no production policy allows unsafe scripts', () => {
  for (const csp of [buildCsp({ nonce: 'abc' }), buildCsp()]) {
    assert.doesNotMatch(scriptSrc(csp), /'unsafe-(inline|eval)'/);
  }
});

test('every path gets exactly one policy: middleware or next.config', async () => {
  const source = fs.readFileSync(new URL('../middleware.js', import.meta.url), 'utf8');
  const matcher = source.match(/matcher: \['(.*)'\]/)[1].replaceAll('\\\\', '\\');
  const rules = (await nextConfig.headers()).filter((r) => r.headers.some((h) => h.key === 'Content-Security-Policy'));
  assert.equal(rules.length, 1);

  const page = new RegExp(`^${matcher}$`);
  const other = new RegExp(`^${rules[0].source}$`);
  const cases = {
    '/': true, '/login': true, '/docs/api': true, '/upload/private': true, '/missing/page': true, '/api': true, '/apiary': true,
    '/api/drive/public/list': false, '/api/v1/openapi.json': false, '/_next/static/chunks/a.js': false, '/pdf.worker.min.mjs': false, '/favicon.ico': false,
  };
  for (const [path, isPage] of Object.entries(cases)) {
    assert.equal(page.test(path), isPage, `middleware: ${path}`);
    assert.equal(other.test(path), !isPage, `next.config: ${path}`);
  }
});
