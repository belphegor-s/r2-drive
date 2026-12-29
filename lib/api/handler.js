import crypto from 'crypto';
import { ApiError } from './errors';
import { LIMITS } from './config';
import { verifyToken, isWellFormedToken } from './tokens';
import { consumeRateLimit, clientIp, assertAuthAttemptAllowed, recordAuthFailure } from './rateLimit';
import { httpStatus } from './store';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

function toApiError(err) {
  if (err instanceof ApiError) return err;
  const status = httpStatus(err);
  if (status === 429 || status === 503) return new ApiError('storage_unavailable', undefined, { retryAfter: 5 });
  return new ApiError('internal_error');
}

/**
 * Run `fn` and turn its result, or anything it throws, into a JSON response with
 * a request ID. Logs carry the request ID, error name and status only: never the
 * message, headers or URL, any of which could hold a token or presigned URL.
 */
export async function respond(fn) {
  const requestId = `req_${crypto.randomUUID()}`;
  const headers = { 'Cache-Control': 'no-store', 'X-Request-Id': requestId };
  try {
    const { status = 200, body } = await fn({ requestId });
    return Response.json(body, { status, headers });
  } catch (err) {
    const apiError = toApiError(err);
    if (apiError.status >= 500) {
      console.error('api error', { requestId, code: apiError.code, cause: err?.name, upstreamStatus: httpStatus(err) });
    }
    if (apiError.retryAfter) headers['Retry-After'] = String(apiError.retryAfter);
    if (apiError.status === 401) headers['WWW-Authenticate'] = 'Bearer realm="r2-drive"';
    return Response.json({ error: { code: apiError.code, message: apiError.message, requestId } }, { status: apiError.status, headers });
  }
}

async function authenticate(req) {
  const header = req.headers.get('authorization');
  if (!header) throw new ApiError('missing_token');
  const secret = /^Bearer +(\S+)$/i.exec(header)?.[1];
  // Malformed tokens are refused here, before they can cost an R2 read.
  if (!secret || !isWellFormedToken(secret)) throw new ApiError('invalid_token');

  const ip = clientIp(req);
  assertAuthAttemptAllowed(ip);
  try {
    return await verifyToken(secret);
  } catch (err) {
    if (err instanceof ApiError) recordAuthFailure(ip);
    throw err;
  }
}

/**
 * Build the exports of a v1 route file.
 * `routes` maps a method to `{ scope, run }`; `scope: null` means any valid token.
 */
export function apiRoute(routes) {
  return Object.fromEntries(
    METHODS.map((method) => [
      method,
      (req) =>
        respond(async () => {
          const route = routes[method];
          if (!route) throw new ApiError('method_not_allowed');
          const token = await authenticate(req);
          await consumeRateLimit(token.id);
          if (route.scope !== null && !token.scopes.includes(route.scope)) {
            throw new ApiError('insufficient_scope', `This request needs the "${route.scope}" scope.`);
          }
          return route.run({ req, token, query: new URL(req.url).searchParams });
        }),
    ]),
  );
}

/** Read a body without ever buffering more than `maxBytes`. */
export async function readBody(req, maxBytes, tooLargeCode = 'invalid_request') {
  const tooLarge = () => new ApiError(tooLargeCode, `The request body is larger than ${maxBytes} bytes.`);
  if (Number(req.headers.get('content-length')) > maxBytes) throw tooLarge();
  const chunks = [];
  let size = 0;
  if (req.body) {
    for await (const chunk of req.body) {
      size += chunk.length;
      if (size > maxBytes) throw tooLarge();
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

export async function readJsonBody(req) {
  const raw = await readBody(req, LIMITS.maxJsonBytes);
  let body;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new ApiError('invalid_request', 'The body must be valid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('invalid_request', 'The body must be a JSON object.');
  return body;
}
