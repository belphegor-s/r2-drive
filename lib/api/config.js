// Limits and constants for the public API. Shared by the routes, the OpenAPI
// document, the docs page and the tests, so the documentation cannot drift.

const MB = 1024 * 1024;
// R2 rejects single PUTs above ~5 GiB.
const HARD_MAX_BYTES = 5000 * MB;

function positiveInt(value, fallback, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : fallback;
}

export const API_BASE_URL = 'https://r2.ayushsharma.me/api/v1';

export const TOKEN_SCOPES = ['upload', 'list', 'download', 'delete'];
export const TOKEN_PREFIX = 'r2d_';

export const LIMITS = {
  maxFileBytes: positiveInt(process.env.API_MAX_FILE_BYTES, 100 * MB, HARD_MAX_BYTES),
  // Vercel rejects request bodies above ~4.5 MB before they reach this app.
  directMaxBytes: 4 * MB,
  requestsPerMinute: positiveInt(process.env.API_RATE_LIMIT_PER_MINUTE, 60),
  failedAuthPerMinute: 20,
  uploadUrlSeconds: 15 * 60,
  uploadIdSeconds: 24 * 60 * 60,
  downloadUrlSeconds: 5 * 60,
  listDefault: 100,
  listMax: 1000,
  // Leaves room for the trash token, which embeds the path a second time.
  maxPathBytes: 300,
  maxJsonBytes: 16 * 1024,
};
