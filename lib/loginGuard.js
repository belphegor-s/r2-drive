// Brute-force protection for the login, kept in R2 so it holds across serverless
// instances. Two independent limits:
//
//   1. Per IP, every password attempt. Strangers can only ever lock out themselves.
//   2. Across all IPs, wrong codes sent with the right password. This stops a
//      leaked password being paired with guessed codes from many addresses.
//
// Each attempt is counted before it is checked, with compare-and-swap writes, so
// parallel guesses cannot slip through. If R2 cannot be reached the login is refused.
import speakeasy from 'speakeasy';
import { readJson, writeJson, isPreconditionFailed, httpStatus, SYSTEM_PREFIX } from './api/store';
import { sign } from './sign-token';

const LOGIN_ROOT = `${SYSTEM_PREFIX}login/`;
const CODE_KEY = `${LOGIN_ROOT}code.json`;
export const WINDOW_MS = 15 * 60_000;
export const MAX_ATTEMPTS = 10;
const STEP_SECONDS = 30;
const MAX_RETRIES = 6;
const MAX_TRACKED_IPS = 5000;

// The message reaches the login page as `result.error`.
export class LoginError extends Error {}
const limited = () => new LoginError('RateLimited');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isCurrent = (entry, now) => Boolean(entry) && now - entry.start < WINDOW_MS;

/** Atomically replace a document. `change` gets the current value and may throw to abort. */
async function updateJson(key, change) {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const found = await readJson(key);
    const { value, result } = change(found?.value || {});
    try {
      await writeJson(key, value, found?.etag || null);
      return result;
    } catch (err) {
      // 412: another attempt won the race. 429: R2 allows ~1 write/s per key.
      if (!isPreconditionFailed(err) && httpStatus(err) !== 429) throw err;
      await sleep(100 * (attempt + 1) + Math.random() * 200);
    }
  }
  throw limited();
}

/** One IPv6 customer controls at least a /64, so those addresses count as one. */
export function networkOf(ip) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

// IPs are stored as keyed hashes, spread over 256 documents that prune themselves.
function locate(ip) {
  const id = sign(`login-ip:v1:${networkOf(ip)}`).slice(0, 32);
  return { id, key: `${LOGIN_ROOT}ip/${id.slice(0, 2)}.json` };
}

// Already-blocked IPs are refused from memory, so a flood costs no R2 operations.
const blocked = new Map(); // id -> time the block ends

export async function countAttempt(ip) {
  const { id, key } = locate(ip);
  const until = blocked.get(id);
  if (until > Date.now()) throw limited();
  blocked.delete(id);

  await updateJson(key, (all) => {
    const now = Date.now();
    const value = Object.fromEntries(Object.entries(all).filter(([, entry]) => isCurrent(entry, now)));
    const entry = value[id] || { start: now, count: 0 };
    if (entry.count >= MAX_ATTEMPTS) {
      if (blocked.size >= MAX_TRACKED_IPS) blocked.clear();
      blocked.set(id, entry.start + WINDOW_MS);
      throw limited();
    }
    value[id] = { start: entry.start, count: entry.count + 1 };
    return { value };
  });
}

export async function clearAttempts(ip) {
  const { id, key } = locate(ip);
  await updateJson(key, ({ [id]: _cleared, ...value }) => ({ value }));
}

/** Check a 2FA code and use it up: a code, or any older one, never works twice. */
export async function consumeCode(code, secret) {
  return updateJson(CODE_KEY, ({ lastStep = 0, failures }) => {
    const now = Date.now();
    const current = isCurrent(failures, now) ? failures : { start: now, count: 0 };
    if (current.count >= MAX_ATTEMPTS) throw limited();

    const time = Math.floor(now / 1000);
    // Allows 30 seconds of clock drift either way.
    const match = /^\d{6}$/.test(code) && speakeasy.totp.verifyDelta({ secret, encoding: 'base32', token: code, window: 1, time, step: STEP_SECONDS });
    const step = match ? Math.floor(time / STEP_SECONDS) + match.delta : 0;
    if (step > lastStep) return { value: { lastStep: step }, result: true };
    return { value: { lastStep, failures: { start: current.start, count: current.count + 1 } }, result: false };
  });
}
