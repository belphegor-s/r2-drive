// Every error the API can return. `code` values are a public contract.
export const ERRORS = {
  invalid_request: { status: 400, message: 'The request is malformed or a field is invalid.' },
  invalid_path: { status: 400, message: 'The path is not valid.' },
  checksum_mismatch: { status: 400, message: 'The body does not match the SHA-256 you sent.' },
  missing_token: { status: 401, message: 'Send a token in the header: Authorization: Bearer <token>.' },
  invalid_token: { status: 401, message: 'The token is not valid.' },
  token_expired: { status: 401, message: 'The token has expired.' },
  token_revoked: { status: 401, message: 'The token has been revoked.' },
  insufficient_scope: { status: 403, message: 'The token does not have the scope this request needs.' },
  path_not_allowed: { status: 403, message: "The path is outside the token's prefix." },
  file_not_found: { status: 404, message: 'No file exists at that path.' },
  not_found: { status: 404, message: 'No such endpoint.' },
  method_not_allowed: { status: 405, message: 'This endpoint does not support that method.' },
  path_exists: { status: 409, message: 'A file already exists at that path. Files are never overwritten.' },
  upload_incomplete: { status: 409, message: 'The file has not been uploaded yet.' },
  file_too_large: { status: 413, message: 'The file is larger than the limit.' },
  upload_mismatch: { status: 422, message: 'The stored file does not match the size or SHA-256 you declared.' },
  rate_limited: { status: 429, message: 'Too many requests. Wait, then retry.' },
  internal_error: { status: 500, message: 'Something went wrong. Retry, and quote the request ID if it continues.' },
  storage_unavailable: { status: 503, message: 'Storage is temporarily unavailable. Wait, then retry.' },
};

export class ApiError extends Error {
  constructor(code, message, { retryAfter } = {}) {
    super(message || ERRORS[code].message);
    this.name = 'ApiError';
    this.code = code;
    this.status = ERRORS[code].status;
    this.retryAfter = retryAfter;
  }
}
