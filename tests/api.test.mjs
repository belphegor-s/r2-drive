import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { objects, calls, store } from './fakeR2.mjs';
import * as tokens from '@/lib/api/tokens';
import { LIMITS } from '@/lib/api/config';
import { ERRORS } from '@/lib/api/errors';
import { openapi } from '@/lib/api/openapi';
import * as tokenRoute from '@/app/api/v1/token/route';
import * as uploads from '@/app/api/v1/uploads/route';
import * as complete from '@/app/api/v1/uploads/complete/route';
import * as files from '@/app/api/v1/files/route';
import * as metadata from '@/app/api/v1/files/metadata/route';
import * as downloadUrl from '@/app/api/v1/files/download-url/route';
import * as fallback from '@/app/api/v1/[...rest]/route';

const PREFIX = 'backups/pi/';
const FILE = `${PREFIX}a.enc`;
const BODY = Buffer.from('hello backup');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const uploadInput = (over = {}) => ({ path: FILE, size: BODY.length, sha256: sha(BODY), ...over });

let ipCounter = 0;
beforeEach(() => {
  objects.clear();
  calls.length = 0;
  ipCounter += 1; // fresh IP, so failed-login limits do not leak between tests
});

async function call(route, method, url, { token, json, body, headers = {} } = {}) {
  const req = new Request(`http://localhost/api/v1${url}`, {
    method,
    headers: { 'x-real-ip': `10.0.0.${ipCounter}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: json ? JSON.stringify(json) : body,
    ...(json || body ? { duplex: 'half' } : {}),
  });
  const res = await route[method](req);
  return { status: res.status, headers: res.headers, body: await res.json() };
}

async function mint(scopes = ['upload', 'list', 'download', 'delete'], over = {}) {
  const { secret, token } = await tokens.createToken({ name: 'test', scopes, prefix: PREFIX, ...over });
  return { secret, id: token.id };
}

function assertError(res, code) {
  assert.equal(res.body.error?.code, code);
  assert.equal(res.status, ERRORS[code].status);
  assert.match(res.body.error.requestId, /^req_/);
  assert.equal(res.body.error.requestId, res.headers.get('x-request-id'));
  assert.deepEqual(Object.keys(res.body.error), ['code', 'message', 'requestId']);
}

const OPERATIONS = {
  upload: [
    (token) => call(uploads, 'POST', '/uploads', { token, json: uploadInput() }),
    (token) => call(complete, 'POST', '/uploads/complete', { token, json: { uploadId: 'x.y' } }),
    (token) => call(files, 'PUT', `/files?path=${FILE}`, { token, body: BODY, headers: { 'x-content-sha256': sha(BODY) } }),
  ],
  list: [
    (token) => call(files, 'GET', '/files', { token }),
    (token) => call(metadata, 'GET', `/files/metadata?path=${FILE}`, { token }),
  ],
  download: [(token) => call(downloadUrl, 'POST', '/files/download-url', { token, json: { path: FILE } })],
  delete: [(token) => call(files, 'DELETE', `/files?path=${FILE}`, { token })],
};

// ─── Tokens ──────────────────────────────────────────────────────────────────
test('missing token: JSON 401 on every endpoint, never a redirect', async () => {
  for (const op of [...Object.values(OPERATIONS).flat(), (t) => call(tokenRoute, 'GET', '/token', { token: t })]) {
    const res = await op(undefined);
    assertError(res, 'missing_token');
    assert.equal(res.headers.get('location'), null);
  }
});

test('wrong tokens: malformed costs no R2 call, well-formed is looked up and refused', async () => {
  for (const bad of ['nope', 'r2d_short', `r2d_${'a'.repeat(43)}/`]) assertError(await call(tokenRoute, 'GET', '/token', { token: bad }), 'invalid_token');
  assert.equal(calls.length, 0);
  assertError(await call(tokenRoute, 'GET', '/token', { token: `r2d_${'a'.repeat(43)}` }), 'invalid_token');
  assertError(await call(tokenRoute, 'GET', '/token', { headers: { authorization: 'Basic abc' } }), 'invalid_token');
});

test('a token sharing only the stored ID is refused', async () => {
  const { secret, id } = await mint();
  const key = `_system/api-tokens/${id}.json`;
  const record = JSON.parse(objects.get(key).body);
  store(key, JSON.stringify({ ...record, hash: `${id}${'0'.repeat(48)}` }));
  assertError(await call(tokenRoute, 'GET', '/token', { token: secret }), 'invalid_token');
});

test('expired and revoked tokens', async () => {
  const expiring = await mint(undefined, { expiresInDays: 1 });
  assert.equal((await call(tokenRoute, 'GET', '/token', { token: expiring.secret })).status, 200);
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 86_400_001 });
  try {
    assertError(await call(tokenRoute, 'GET', '/token', { token: expiring.secret }), 'token_expired');
  } finally {
    mock.timers.reset();
  }

  const revoked = await mint();
  assert.equal((await call(tokenRoute, 'GET', '/token', { token: revoked.secret })).status, 200);
  await tokens.revokeToken(revoked.id);
  for (const op of Object.values(OPERATIONS).flat()) assertError(await op(revoked.secret), 'token_revoked');
});

test('only a hash is stored, and the list never exposes it', async () => {
  const { secret } = await mint();
  await call(tokenRoute, 'GET', '/token', { token: secret });
  const stored = [...objects.values()].map((o) => o.body.toString()).join();
  assert.ok(!stored.includes(secret) && !stored.includes(secret.slice(4)));
  assert.ok(stored.includes(sha(secret)));
  const [listed] = await tokens.listTokens();
  assert.ok(!JSON.stringify(listed).includes(sha(secret)));
  assert.ok(listed.lastUsedAt);
  assert.equal(listed.status, 'active');
});

test('token check returns name, scopes, prefix and expiry', async () => {
  const { secret } = await mint(['upload']);
  const res = await call(tokenRoute, 'GET', '/token', { token: secret });
  assert.deepEqual(res.body, { name: 'test', scopes: ['upload'], prefix: PREFIX, expiresAt: null });
});

test('token input validation', async () => {
  const ok = { name: 'x', scopes: ['upload'], prefix: 'backups/pi' };
  assert.equal((await tokens.createToken(ok)).token.prefix, PREFIX);
  for (const over of [{ name: '' }, { scopes: [] }, { scopes: ['admin'] }, { prefix: '' }, { prefix: '/' }, { prefix: '../x' }, { prefix: '.trash/' }, { prefix: 'a//' }, { expiresInDays: 0 }, { expiresInDays: 1.5 }]) {
    await assert.rejects(tokens.createToken({ ...ok, ...over }), { name: 'ApiError' }, JSON.stringify(over));
  }
});

// ─── Scopes ──────────────────────────────────────────────────────────────────
test('each scope allows its own operations and nothing else', async () => {
  for (const scope of Object.keys(OPERATIONS)) {
    const { secret } = await mint([scope]);
    for (const [needed, ops] of Object.entries(OPERATIONS)) {
      for (const op of ops) {
        objects.delete(`private/${FILE}`);
        if (needed !== 'upload') store(`private/${FILE}`, BODY);
        const res = await op(secret);
        if (needed === scope) assert.notEqual(res.status, 403, `${scope} should allow ${needed}`);
        else {
          assertError(res, 'insufficient_scope');
          assert.equal(objects.has(`private/${FILE}`), needed !== 'upload');
        }
      }
    }
  }
});

// ─── Paths ───────────────────────────────────────────────────────────────────
const BAD_PATHS = [
  ['', 'invalid_path'],
  ['/etc/passwd', 'invalid_path'],
  [`/${FILE}`, 'invalid_path'],
  [`${PREFIX}../secret`, 'invalid_path'],
  [`${PREFIX}..`, 'invalid_path'],
  [`${PREFIX}./a`, 'invalid_path'],
  [`${PREFIX}/a`, 'invalid_path'],
  [PREFIX, 'invalid_path'],
  [`${PREFIX}%2e%2e/a`, 'invalid_path'],
  [`${PREFIX}%252e%252e%252fa`, 'invalid_path'],
  [`${PREFIX}..\\a`, 'invalid_path'],
  [`${PREFIX}a\u0000b`, 'invalid_path'],
  [`${PREFIX}a\nb`, 'invalid_path'],
  [`${PREFIX}a\u200bb`, 'invalid_path'],
  [`${PREFIX}a\u202eb`, 'invalid_path'],
  [`${PREFIX}\uff0e\uff0e/a`, 'invalid_path'],
  [`${PREFIX}\u2025/a`, 'invalid_path'],
  [`${PREFIX}a\uff0fb`, 'invalid_path'],
  [`${PREFIX}cafe\u0301`, 'invalid_path'],
  [`${PREFIX} a`, 'invalid_path'],
  [`${PREFIX}a"b`, 'invalid_path'],
  [`${PREFIX}.keep`, 'invalid_path'],
  [`${PREFIX}.TRASH/a`, 'invalid_path'],
  ['.trash/x/a', 'invalid_path'],
  [`${PREFIX}${'a'.repeat(300)}`, 'invalid_path'],
  ['other/a', 'path_not_allowed'],
  ['backups/pi-other/a', 'path_not_allowed'],
  ['backups/pi', 'path_not_allowed'],
  ['Backups/pi/a', 'path_not_allowed'],
  ['_system/api-tokens/x.json', 'path_not_allowed'],
];

test('paths cannot escape the prefix on any endpoint', async () => {
  const { secret: token } = await mint();
  const before = [...objects.keys()].filter((k) => !k.startsWith('_system/api-state/'));
  for (const [path, code] of BAD_PATHS) {
    const q = encodeURIComponent(path);
    // One at a time: parallel calls on one token would only wait on its rate counter.
    const results = [];
    results.push(await call(uploads, 'POST', '/uploads', { token, json: uploadInput({ path }) }));
    results.push(await call(downloadUrl, 'POST', '/files/download-url', { token, json: { path } }));
    results.push(await call(metadata, 'GET', `/files/metadata?path=${q}`, { token }));
    results.push(await call(files, 'DELETE', `/files?path=${q}`, { token }));
    results.push(await call(files, 'PUT', `/files?path=${q}`, { token, body: BODY, headers: { 'x-content-sha256': sha(BODY) } }));
    for (const res of results) assertError(res, code);
  }
  for (const path of [undefined, null, 5, ['a'], { a: 1 }]) assertError(await call(uploads, 'POST', '/uploads', { token, json: uploadInput({ path }) }), 'invalid_path');
  assert.deepEqual([...objects.keys()].filter((k) => !k.startsWith('_system/api-state/')), before);
});

test('listing stays inside the prefix, paginates, and survives a forged cursor', async () => {
  const { secret: token } = await mint(['list']);
  for (const n of ['a', 'b', 'c/d', '2026-01', '2026-02']) store(`private/${PREFIX}${n}`, 'x');
  store(`private/${PREFIX}.keep`, '');
  store('private/backups/pi-other/z', 'x');
  store('private/other', 'x');

  const seen = [];
  let cursor = '';
  do {
    const res = await call(files, 'GET', `/files?limit=2${cursor && `&cursor=${cursor}`}`, { token });
    assert.equal(res.status, 200);
    seen.push(...res.body.files.map((f) => f.path));
    cursor = res.body.nextCursor;
  } while (cursor);
  assert.deepEqual(seen, ['2026-01', '2026-02', 'a', 'b', 'c/d'].map((n) => PREFIX + n));

  const partial = await call(files, 'GET', `/files?prefix=${PREFIX}2026-`, { token });
  assert.equal(partial.body.files.length, 2);

  for (const p of ['other', 'backups/', 'backups/pi', 'backups/pi-other/']) assertError(await call(files, 'GET', `/files?prefix=${p}`, { token }), 'path_not_allowed');
  assertError(await call(files, 'GET', `/files?prefix=${PREFIX}../`, { token }), 'invalid_path');
  const forged = Buffer.from('other').toString('base64url');
  assertError(await call(files, 'GET', `/files?cursor=${forged}`, { token }), 'invalid_request');
  for (const l of ['0', '1001', 'x', '1.5']) assertError(await call(files, 'GET', `/files?limit=${l}`, { token }), 'invalid_request');
});

// ─── Uploading ───────────────────────────────────────────────────────────────
test('presigned upload signs size, type, checksum and no-overwrite', async () => {
  const { secret: token } = await mint(['upload']);
  const res = await call(uploads, 'POST', '/uploads', { token, json: uploadInput() });
  assert.equal(res.status, 201);
  const url = new URL(res.body.url);
  assert.ok(url.pathname.endsWith(`/private/${FILE}`));
  assert.deepEqual(url.searchParams.get('X-Amz-SignedHeaders').split(';'), ['content-length', 'content-type', 'host', 'if-none-match', 'x-amz-checksum-sha256']);
  assert.equal(url.searchParams.get('X-Amz-Expires'), String(LIMITS.uploadUrlSeconds));
  assert.equal(res.body.headers['If-None-Match'], '*');
  assert.equal(res.body.headers['x-amz-checksum-sha256'], Buffer.from(sha(BODY), 'hex').toString('base64'));
});

test('existing paths are refused with 409 and left untouched', async () => {
  const { secret: token } = await mint(['upload']);
  store(`private/${FILE}`, 'original');
  assertError(await call(uploads, 'POST', '/uploads', { token, json: uploadInput() }), 'path_exists');
  assertError(await call(files, 'PUT', `/files?path=${FILE}`, { token, body: BODY, headers: { 'x-content-sha256': sha(BODY) } }), 'path_exists');
  assert.equal(objects.get(`private/${FILE}`).body.toString(), 'original');
});

test('of many simultaneous direct uploads, exactly one wins', async () => {
  const { secret: token } = await mint(['upload']);
  const res = await Promise.all([1, 2, 3].map((n) => call(files, 'PUT', `/files?path=${FILE}`, { token, body: Buffer.from(`v${n}`), headers: { 'x-content-sha256': sha(`v${n}`) } })));
  assert.deepEqual(res.map((r) => r.status).sort(), [201, 409, 409]);
});

test('oversized and invalid sizes', async () => {
  const { secret: token } = await mint(['upload']);
  assertError(await call(uploads, 'POST', '/uploads', { token, json: uploadInput({ size: LIMITS.maxFileBytes + 1 }) }), 'file_too_large');
  assert.equal((await call(uploads, 'POST', '/uploads', { token, json: uploadInput({ size: LIMITS.maxFileBytes }) })).status, 201);
  for (const size of [0, -1, 1.5, '12', null, undefined, 1e400]) assertError(await call(uploads, 'POST', '/uploads', { token, json: uploadInput({ size }) }), 'invalid_request');

  const big = Buffer.alloc(LIMITS.directMaxBytes + 1);
  const headers = { 'x-content-sha256': sha(big) };
  assertError(await call(files, 'PUT', `/files?path=${FILE}`, { token, body: big, headers }), 'file_too_large');
  // Same, but streamed without a Content-Length to trust.
  const stream = new ReadableStream({ start: (c) => { for (let i = 0; i < 5; i += 1) c.enqueue(new Uint8Array(1024 * 1024)); c.close(); } });
  assertError(await call(files, 'PUT', `/files?path=${FILE}`, { token, body: stream, headers }), 'file_too_large');
  const exact = Buffer.alloc(LIMITS.directMaxBytes);
  assert.equal((await call(files, 'PUT', `/files?path=${FILE}`, { token, body: exact, headers: { 'x-content-sha256': sha(exact) } })).status, 201);
});

test('bad checksum, content type and JSON', async () => {
  const { secret: token } = await mint(['upload']);
  const put = (headers) => call(files, 'PUT', `/files?path=${FILE}`, { token, body: BODY, headers });
  assertError(await put({ 'x-content-sha256': sha('other') }), 'checksum_mismatch');
  assertError(await put({}), 'invalid_request');
  assertError(await call(uploads, 'POST', '/uploads', { token, json: uploadInput({ sha256: 'zz' }) }), 'invalid_request');
  assertError(await call(uploads, 'POST', '/uploads', { token, json: uploadInput({ contentType: 'text/html\r\nX: 1' }) }), 'invalid_request');
  for (const body of ['{', '[]', 'null', JSON.stringify({ x: 'a'.repeat(20000) })]) assertError(await call(uploads, 'POST', '/uploads', { token, body }), 'invalid_request');
  assert.ok(!objects.has(`private/${FILE}`));
});

test('complete: succeeds only when the stored file matches', async () => {
  const { secret: token } = await mint(['upload']);
  const { uploadId } = (await call(uploads, 'POST', '/uploads', { token, json: uploadInput() })).body;
  const finish = (t = token, id = uploadId) => call(complete, 'POST', '/uploads/complete', { token: t, json: { uploadId: id } });

  assertError(await finish(), 'upload_incomplete');
  store(`private/${FILE}`, 'wrong size!');
  assertError(await finish(), 'upload_mismatch');
  store(`private/${FILE}`, Buffer.alloc(BODY.length, 'x')); // right size, wrong bytes
  assertError(await finish(), 'upload_mismatch');
  store(`private/${FILE}`, BODY);
  const done = await finish();
  assert.equal(done.status, 200);
  assert.equal(done.body.sha256, sha(BODY));
  assert.equal((await finish()).status, 200); // repeatable

  // Tampered, foreign and expired upload IDs
  const [payload, signature] = uploadId.split('.');
  const altered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), path: `${PREFIX}b` })).toString('base64url');
  for (const id of [`${altered}.${signature}`, payload, `${uploadId}.x`, '', null, 5]) assertError(await finish(token, id), 'invalid_request');
  assertError(await finish((await mint(['upload'])).secret), 'invalid_request');
  mock.timers.enable({ apis: ['Date'], now: Date.now() + LIMITS.uploadIdSeconds * 1000 + 1 });
  try {
    assertError(await finish(), 'invalid_request');
  } finally {
    mock.timers.reset();
  }
});

// ─── Reading and deleting ────────────────────────────────────────────────────
test('metadata, download URL and delete-to-trash', async () => {
  const { secret: token } = await mint();
  assertError(await call(metadata, 'GET', `/files/metadata?path=${FILE}`, { token }), 'file_not_found');
  assertError(await call(downloadUrl, 'POST', '/files/download-url', { token, json: { path: FILE } }), 'file_not_found');
  assertError(await call(files, 'DELETE', `/files?path=${FILE}`, { token }), 'file_not_found');

  store(`private/${FILE}`, BODY);
  assert.equal((await call(metadata, 'GET', `/files/metadata?path=${FILE}`, { token })).body.sha256, sha(BODY));
  const dl = await call(downloadUrl, 'POST', '/files/download-url', { token, json: { path: FILE } });
  assert.equal(new URL(dl.body.url).searchParams.get('X-Amz-Expires'), String(LIMITS.downloadUrlSeconds));

  assert.deepEqual((await call(files, 'DELETE', `/files?path=${FILE}`, { token })).body, { path: FILE, trashed: true });
  assert.ok(!objects.has(`private/${FILE}`));
  assert.ok([...objects.keys()].some((k) => k.startsWith('private/.trash/') && k.endsWith(`/${FILE}`)));
});

test('the longest allowed path still fits the trash token limits', async () => {
  const { secret: token } = await mint();
  const path = `${PREFIX}${'d'.repeat(140)}/`.padEnd(LIMITS.maxPathBytes, 'n');
  store(`private/${path}`, BODY);
  assert.equal((await call(files, 'DELETE', `/files?path=${path}`, { token })).status, 200);
  const trashed = [...objects.keys()].find((k) => k.startsWith('private/.trash/'));
  assert.ok(Buffer.byteLength(trashed) <= 1024);
  assert.ok(trashed.split('/')[2].length <= 512);
});

// ─── Rate limits, errors, logs, docs ─────────────────────────────────────────
test('per-token rate limit is exact under concurrency and resets', async () => {
  const { secret: token } = await mint(['list']);
  const original = LIMITS.requestsPerMinute;
  LIMITS.requestsPerMinute = 3;
  try {
    const res = await Promise.all([1, 2, 3, 4, 5].map(() => call(tokenRoute, 'GET', '/token', { token })));
    assert.equal(res.filter((r) => r.status === 200).length, 3);
    const limited = res.find((r) => r.status === 429);
    assertError(limited, 'rate_limited');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    mock.timers.enable({ apis: ['Date'], now: Date.now() + 61_000 });
    assert.equal((await call(tokenRoute, 'GET', '/token', { token })).status, 200);
  } finally {
    mock.timers.reset();
    LIMITS.requestsPerMinute = original;
  }
});

test('repeated failed logins from one IP are limited', async () => {
  const guess = () => call(tokenRoute, 'GET', '/token', { token: `r2d_${crypto.randomBytes(32).toString('base64url')}` });
  for (let i = 0; i < LIMITS.failedAuthPerMinute; i += 1) assertError(await guess(), 'invalid_token');
  assertError(await guess(), 'rate_limited');
});

test('unknown endpoints and methods return JSON errors', async () => {
  assertError(await call(fallback, 'GET', '/nope'), 'not_found');
  assertError(await call(tokenRoute, 'DELETE', '/token'), 'method_not_allowed');
});

test('storage failures return a generic error and log no secrets', async () => {
  const { r2Client } = await import('@/lib/r2/client');
  const { secret: token } = await mint();
  const send = r2Client.send;
  const log = mock.method(console, 'error', () => {});
  r2Client.send = async () => { throw Object.assign(new Error(`leak ${token} https://signed`), { name: 'Boom', $metadata: { httpStatusCode: 500 } }); };
  try {
    const res = await call(tokenRoute, 'GET', '/token', { token });
    assertError(res, 'internal_error');
    assert.ok(!JSON.stringify([res.body, log.mock.calls.map((c) => c.arguments)]).match(/r2d_|https:|leak/));
  } finally {
    r2Client.send = send;
    log.mock.restore();
  }
});

test('OpenAPI document matches the routes, scopes and error codes', async () => {
  const routes = { '/token': tokenRoute, '/uploads': uploads, '/uploads/complete': complete, '/files': files, '/files/metadata': metadata, '/files/download-url': downloadUrl };
  assert.deepEqual(Object.keys(openapi.paths).sort(), Object.keys(routes).sort());
  const { secret: noScopes } = await mint(['upload']);
  for (const [path, route] of Object.entries(routes)) {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      const op = openapi.paths[path][method.toLowerCase()];
      const res = await call(route, method, path, { token: noScopes, ...(method === 'GET' ? {} : { body: '{}' }) });
      if (!op) assertError(res, 'method_not_allowed');
      else if (op['x-scope'] && op['x-scope'] !== 'upload') assert.match(res.body.error.message, new RegExp(`"${op['x-scope']}"`));
      else assert.notEqual(res.status, 405);
    }
  }
  const refs = JSON.stringify(openapi).match(/#\/components\/[A-Za-z]+\/[A-Za-z0-9]+/g);
  for (const r of new Set(refs)) assert.ok(r.slice(2).split('/').reduce((o, k) => o?.[k], openapi), r);
});
