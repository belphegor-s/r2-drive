import crypto from 'crypto';
import { iterateAllObjects } from '../r2/listing';
import { ApiError } from './errors';
import { TOKEN_PREFIX, TOKEN_SCOPES } from './config';
import { validateTokenPrefix } from './paths';
import { SYSTEM_PREFIX, systemBucket, readJson, writeJson, isPreconditionFailed } from './store';

const TOKENS_ROOT = `${SYSTEM_PREFIX}api-tokens/`;
const STATE_ROOT = `${SYSTEM_PREFIX}api-state/`;
const TOKEN_RE = new RegExp(`^${TOKEN_PREFIX}[A-Za-z0-9_-]{43}$`);
const ID_RE = /^[a-f0-9]{16}$/;
const MAX_EXPIRY_DAYS = 3650;

// Tokens carry 256 random bits, so a plain SHA-256 is enough: there is nothing
// for a slow password hash to protect against.
const hashToken = (secret) => crypto.createHash('sha256').update(secret).digest('hex');
const idFromHash = (hash) => hash.slice(0, 16);
const tokenKey = (id) => `${TOKENS_ROOT}${id}.json`;
export const stateKey = (id) => `${STATE_ROOT}${id}.json`;

export const isWellFormedToken = (secret) => TOKEN_RE.test(secret);

export function tokenStatus(token, now = Date.now()) {
  if (token.revokedAt) return 'revoked';
  if (token.expiresAt && Date.parse(token.expiresAt) <= now) return 'expired';
  return 'active';
}

function publicView({ id, name, scopes, prefix, createdAt, expiresAt, revokedAt }) {
  return { id, name, scopes, prefix, createdAt, expiresAt, revokedAt };
}

function validateInput(input) {
  const bad = (message) => new ApiError('invalid_request', message);
  const { name, scopes, prefix, expiresInDays = null } = input || {};

  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length > 60 || /\p{C}/u.test(cleanName)) throw bad('Name must be 1 to 60 printable characters.');
  if (!Array.isArray(scopes) || scopes.length === 0 || scopes.some((s) => !TOKEN_SCOPES.includes(s))) {
    throw bad(`Choose at least one scope from: ${TOKEN_SCOPES.join(', ')}.`);
  }
  if (expiresInDays !== null && !(Number.isInteger(expiresInDays) && expiresInDays >= 1 && expiresInDays <= MAX_EXPIRY_DAYS)) {
    throw bad(`Expiry must be between 1 and ${MAX_EXPIRY_DAYS} days, or empty for none.`);
  }
  return {
    name: cleanName,
    scopes: TOKEN_SCOPES.filter((s) => scopes.includes(s)),
    prefix: validateTokenPrefix(prefix),
    expiresInDays,
  };
}

/** Create a token. The returned `secret` is the only copy that will ever exist. */
export async function createToken(input) {
  const { name, scopes, prefix, expiresInDays } = validateInput(input);
  const secret = `${TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
  const hash = hashToken(secret);
  const now = Date.now();
  const record = {
    id: idFromHash(hash),
    hash,
    name,
    scopes,
    prefix,
    createdAt: new Date(now).toISOString(),
    expiresAt: expiresInDays ? new Date(now + expiresInDays * 86_400_000).toISOString() : null,
    revokedAt: null,
  };
  await writeJson(tokenKey(record.id), record, null);
  return { secret, token: publicView(record) };
}

export async function listTokens() {
  const ids = [];
  for await (const obj of iterateAllObjects(systemBucket(), TOKENS_ROOT)) {
    const id = obj.Key.slice(TOKENS_ROOT.length).replace(/\.json$/, '');
    if (ID_RE.test(id)) ids.push(id);
  }
  const tokens = await Promise.all(
    ids.map(async (id) => {
      const [record, state] = await Promise.all([readJson(tokenKey(id)), readJson(stateKey(id))]);
      if (!record) return null;
      return { ...publicView(record.value), status: tokenStatus(record.value), lastUsedAt: state?.value.lastUsedAt || null };
    }),
  );
  return tokens.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Revocation keeps the record, so clients get `token_revoked` and the page keeps its history. */
export async function revokeToken(id) {
  if (!ID_RE.test(id || '')) throw new ApiError('invalid_request', 'Unknown token.');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const found = await readJson(tokenKey(id));
    if (!found) throw new ApiError('invalid_request', 'Unknown token.');
    if (found.value.revokedAt) return publicView(found.value);
    const next = { ...found.value, revokedAt: new Date().toISOString() };
    try {
      await writeJson(tokenKey(id), next, found.etag);
      return publicView(next);
    } catch (err) {
      if (!isPreconditionFailed(err)) throw err;
    }
  }
  throw new ApiError('storage_unavailable');
}

/** Resolve a raw bearer token to its record, or throw the matching 401. */
export async function verifyToken(secret) {
  if (!isWellFormedToken(secret)) throw new ApiError('invalid_token');
  const hash = hashToken(secret);
  const found = await readJson(tokenKey(idFromHash(hash)));
  const stored = Buffer.from(String(found?.value.hash || ''), 'hex');
  const actual = Buffer.from(hash, 'hex');
  if (stored.length !== actual.length || !crypto.timingSafeEqual(stored, actual)) throw new ApiError('invalid_token');

  const status = tokenStatus(found.value);
  if (status === 'revoked') throw new ApiError('token_revoked');
  if (status === 'expired') throw new ApiError('token_expired');
  return publicView(found.value);
}
