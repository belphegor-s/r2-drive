// Two layers:
//
//   1. Per token, counted in R2 with compare-and-swap writes, so the limit holds
//      across every serverless instance. Costs one read and one write per call.
//      The same object records when the token was last used, kept apart from the
//      token record so a usage write can never undo a revocation.
//   2. Per IP for failed logins, in memory. Best effort (each instance counts on
//      its own); it exists to save R2 reads, not to protect 256-bit tokens.
import { ApiError } from './errors';
import { LIMITS } from './config';
import { stateKey } from './tokens';
import { readJson, writeJson, isPreconditionFailed, httpStatus } from './store';

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 6;
const MAX_TRACKED_IPS = 5000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function consumeRateLimit(tokenId) {
  const key = stateKey(tokenId);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const found = await readJson(key);
    const now = Date.now();
    const state = found?.value;
    const sameWindow = state && now - state.windowStart < WINDOW_MS;
    const windowStart = sameWindow ? state.windowStart : now;
    const count = sameWindow ? state.count : 0;

    if (count >= LIMITS.requestsPerMinute) {
      throw new ApiError('rate_limited', undefined, { retryAfter: Math.max(1, Math.ceil((windowStart + WINDOW_MS - now) / 1000)) });
    }

    try {
      await writeJson(key, { windowStart, count: count + 1, lastUsedAt: new Date(now).toISOString() }, found?.etag || null);
      return;
    } catch (err) {
      // 412: another request won the race. 429: R2 allows ~1 write/s per key.
      if (!isPreconditionFailed(err) && httpStatus(err) !== 429) throw err;
      await sleep(100 * (attempt + 1) + Math.random() * 200);
    }
  }
  // Could not record the call, so refuse it: failing open would defeat the limit.
  throw new ApiError('rate_limited', undefined, { retryAfter: 2 });
}

const failures = new Map(); // ip -> { start, count }

export function clientIp(req) {
  return req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
}

export function assertAuthAttemptAllowed(ip) {
  const entry = failures.get(ip);
  if (!entry) return;
  const age = Date.now() - entry.start;
  if (age >= WINDOW_MS) failures.delete(ip);
  else if (entry.count >= LIMITS.failedAuthPerMinute) {
    throw new ApiError('rate_limited', undefined, { retryAfter: Math.ceil((WINDOW_MS - age) / 1000) });
  }
}

export function recordAuthFailure(ip) {
  const entry = failures.get(ip);
  if (entry && Date.now() - entry.start < WINDOW_MS) {
    entry.count += 1;
    return;
  }
  if (failures.size >= MAX_TRACKED_IPS) failures.clear();
  failures.set(ip, { start: Date.now(), count: 1 });
}
