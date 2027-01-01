import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import speakeasy from 'speakeasy';
import { encode } from 'next-auth/jwt';
import { objects, calls, store } from './fakeR2.mjs';
import { authOptions } from '@/lib/auth';
import { MAX_ATTEMPTS, WINDOW_MS, networkOf } from '@/lib/loginGuard';
import { safeEqual } from '@/lib/safeEqual';
import { isInsideRoot } from '@/lib/r2/keys';
import { isValidApiKey } from '@/lib/r2/client';
import { escapeHtml } from '@/utils/escapeHtml';
import { formatDuration, shareLinkEmail } from '@/lib/email/shareLink';

const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const GOOD = { username: 'admin', password: 'correct horse' };
const { authorize } = authOptions.providers[0].options;
const code = (offset = 0) => speakeasy.totp({ secret: TOTP_SECRET, encoding: 'base32', time: Math.floor(Date.now() / 1000) + offset });
const wrongCode = () => ['000000', '111111', '222222', '333333'].find((c) => ![code(-30), code(), code(30)].includes(c));
const login = (over = {}, ip = '198.51.100.1') => authorize({ ...GOOD, otp: code(), ...over }, { headers: { 'x-real-ip': ip } });

let clock = Date.parse('2027-01-01T00:00:00Z');
beforeEach(() => {
  objects.clear();
  calls.length = 0;
  clock += 24 * 3600_000; // past every block kept in memory
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: clock });
  Object.assign(process.env, { ADMIN_USERNAME: GOOD.username, ADMIN_PASSWORD: GOOD.password, TOTP_SECRET, INTERNAL_API_KEY: 'internal' });
});

test('login needs the username, password and code', async () => {
  assert.equal(await login({ username: 'x' }), null);
  assert.equal(await login({ password: 'x' }), null);
  assert.equal(await login({ otp: wrongCode() }), null);
  assert.equal(await login({ otp: undefined }), null);
  assert.equal((await login()).id, '1');
});

test('missing configuration refuses everyone', async () => {
  delete process.env.ADMIN_USERNAME;
  delete process.env.ADMIN_PASSWORD;
  await assert.rejects(login({ username: undefined, password: undefined }), { message: 'Unavailable' });
});

test('a code works once, even for simultaneous logins', async () => {
  const results = await Promise.all([login({}, '198.51.100.2'), login({}, '198.51.100.3'), login({}, '198.51.100.4')]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await login(), null);
  mock.timers.tick(30_000);
  assert.equal(await login({ otp: code(-30) }), null, 'the used code is still inside the drift window');
  assert.ok(await login());
});

test('an IP is blocked after too many attempts, and only that IP', async () => {
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) assert.equal(await login({ password: 'guess' }), null);
  await assert.rejects(login(), { message: 'RateLimited' });
  const before = calls.length;
  await assert.rejects(login(), { message: 'RateLimited' });
  assert.equal(calls.length, before, 'a blocked IP costs no R2 operations');
  assert.ok(await login({}, '203.0.113.9'));
  mock.timers.tick(WINDOW_MS);
  assert.ok(await login());
});

test('parallel guesses cannot exceed the limit', async () => {
  const results = await Promise.allSettled(Array.from({ length: 25 }, () => login({ password: 'guess' })));
  assert.ok(results.filter((r) => r.status === 'fulfilled').length <= MAX_ATTEMPTS);
});

test('codes cannot be guessed from many IPs once the password is known', async () => {
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) assert.equal(await login({ otp: wrongCode() }, `192.0.2.${i}`), null);
  await assert.rejects(login({}, '192.0.2.200'), { message: 'RateLimited' });
});

test('wrong passwords never lock out the owner', async () => {
  for (let i = 0; i < 30; i += 1) await login({ password: 'guess' }, `192.0.2.${i}`);
  assert.ok(await login());
});

test('IPv6 addresses are limited per /64', () => {
  assert.equal(networkOf('2001:db8:1:2::1'), networkOf('2001:0db8:0001:0002:ffff:1:2:3'));
  assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0');
  assert.equal(networkOf('::ffff:192.0.2.1'), '192.0.2.1');
});

test('sessions end when the credentials change', async () => {
  const secret = process.env.NEXTAUTH_SECRET;
  const read = async (claims) => authOptions.jwt.decode({ token: await encode({ token: claims, secret }), secret });
  const claims = authOptions.callbacks.jwt({ token: { sub: '1' }, user: { id: '1' } });
  assert.equal((await read(claims)).sub, '1');
  assert.equal(await read({ sub: '1' }), null, 'sessions from before this check');
  process.env.ADMIN_PASSWORD = 'changed';
  assert.equal(await read(claims), null);
});

test('secrets: unset never matches', () => {
  assert.equal(safeEqual('a', 'a'), true);
  for (const [a, b] of [['a', 'b'], ['', ''], [undefined, undefined], [null, undefined]]) assert.equal(safeEqual(a, b), false);
  delete process.env.INTERNAL_API_KEY;
  assert.equal(isValidApiKey(new Request('http://x')), false);
});

test('keys cannot leave the drive root', () => {
  assert.equal(isInsideRoot('private/a/b..c.txt', 'private'), true);
  for (const key of ['_system/a', 'private-other/a', 'private/../_system/a', null, {}]) assert.equal(isInsideRoot(key, 'private'), false);
});

test('email text is escaped', () => assert.equal(escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;'));

test('share email: escaped HTML, plain text and a clear expiry', () => {
  const url = 'https://r2.example/f?a=1&b=2';
  const mail = shareLinkEmail({ fileName: '<b>x</b>\r\n.pdf', url, expiry: 5400, now: Date.parse('2027-01-01T09:00:00Z') });
  assert.doesNotMatch(mail.html, /<b>/);
  assert.match(mail.html, /href="https:\/\/r2\.example\/f\?a=1&amp;b=2"/);
  assert.doesNotMatch(mail.subject, /[\r\n]/);
  assert.ok(mail.text.includes(url));
  assert.match(mail.text, /expires in 1 hour 30 minutes \(1 Jan, 10:30 UTC\)/);
  assert.deepEqual([30, 60, 604800, 90061].map(formatDuration), ['30 seconds', '1 minute', '7 days', '1 day 1 hour']);
});
