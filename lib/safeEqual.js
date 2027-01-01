import crypto from 'crypto';

const digest = (value) => crypto.createHash('sha256').update(value).digest();

/** Constant-time string comparison. An unset or empty secret never matches. */
export function safeEqual(input, secret) {
  if (typeof input !== 'string' || typeof secret !== 'string' || !secret) return false;
  return crypto.timingSafeEqual(digest(input), digest(secret));
}
