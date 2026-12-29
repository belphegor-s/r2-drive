// OpenAPI 3.1 description of /api/v1. The /docs/api page renders its endpoint
// reference from this object, so the page and the document always agree.
// Every token, ID and URL here is a made-up example.
import { API_BASE_URL, LIMITS, TOKEN_SCOPES } from './config';
import { ERRORS } from './errors';

const PATH = 'backups/picloud/2026-01-31.tar.enc';
const SHA = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
const FILE = { path: PATH, size: 15728640, contentType: 'application/octet-stream', sha256: SHA, lastModified: '2026-01-31T03:00:12.000Z' };

const AUTH_ERRORS = ['missing_token', 'invalid_token', 'token_expired', 'token_revoked', 'rate_limited', 'internal_error', 'storage_unavailable'];

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema, example) => ({ 'application/json': { schema, example } });

// Group error codes by HTTP status, the way OpenAPI wants them.
function responses(status, description, schema, example, codes) {
  const out = { [status]: { description, headers: { 'X-Request-Id': { $ref: '#/components/headers/RequestId' } }, content: json(ref(schema), example) } };
  for (const code of [...codes, ...AUTH_ERRORS]) {
    const key = ERRORS[code].status;
    out[key] ||= {
      description: '',
      headers: { 'X-Request-Id': { $ref: '#/components/headers/RequestId' }, ...(key === 429 || key === 503 ? { 'Retry-After': { $ref: '#/components/headers/RetryAfter' } } : {}) },
      content: { 'application/json': { schema: ref('Error'), examples: {} } },
    };
    out[key].description = [out[key].description, `\`${code}\``].filter(Boolean).join(', ');
    out[key].content['application/json'].examples[code] = { value: { error: { code, message: ERRORS[code].message, requestId: 'req_00000000-0000-4000-8000-000000000000' } } };
  }
  return out;
}

const pathParam = { name: 'path', in: 'query', required: true, description: 'Full file path, URL-encoded. Must be inside the token prefix.', schema: ref('FilePath'), example: PATH };

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'R2 Drive API',
    version: '1.0.0',
    description: 'Upload files to private storage and get them back. Files are never public and never overwritten.',
  },
  servers: [{ url: API_BASE_URL }],
  security: [{ bearerAuth: [] }],
  paths: {
    '/token': {
      get: {
        operationId: 'getToken',
        summary: 'Check a token',
        description: 'Returns what the token can do. Works with any valid token, whatever its scopes.',
        responses: responses(200, 'The token is valid', 'Token', { name: 'picloud', scopes: ['upload'], prefix: 'backups/picloud/', expiresAt: null }, []),
      },
    },
    '/uploads': {
      post: {
        operationId: 'createUpload',
        summary: 'Request an upload',
        'x-scope': 'upload',
        description: `Returns a URL that accepts exactly this file for ${LIMITS.uploadUrlSeconds / 60} minutes. PUT the file to \`url\` with every header in \`headers\`, unchanged. The size, type and SHA-256 are signed, so R2 refuses anything else. R2 answers the PUT with 200 when the file is stored, or 412 if the path is already taken.`,
        requestBody: { required: true, content: json(ref('UploadRequest'), { path: PATH, size: FILE.size, sha256: SHA, contentType: FILE.contentType }) },
        responses: responses(
          201,
          'Upload URL created',
          'Upload',
          {
            uploadId: 'EXAMPLE_UPLOAD_ID.EXAMPLE_SIGNATURE',
            path: PATH,
            method: 'PUT',
            url: 'https://example.r2.cloudflarestorage.com/example-bucket/EXAMPLE?X-Amz-Signature=EXAMPLE',
            headers: { 'Content-Type': FILE.contentType, 'If-None-Match': '*', 'x-amz-checksum-sha256': 'n4bQgYhMfWWaL+qgxVrQFaO/TxsrC4Is0V1sFbDwCgg=' },
            expiresAt: '2026-01-31T03:15:00.000Z',
          },
          ['invalid_request', 'invalid_path', 'insufficient_scope', 'path_not_allowed', 'path_exists', 'file_too_large'],
        ),
      },
    },
    '/uploads/complete': {
      post: {
        operationId: 'completeUpload',
        summary: 'Complete an upload',
        'x-scope': 'upload',
        description: `Checks that the file exists and that its size and SHA-256 match the request. Use the same token that requested the upload. Safe to repeat for ${LIMITS.uploadIdSeconds / 3600} hours.`,
        requestBody: { required: true, content: json(ref('CompleteRequest'), { uploadId: 'EXAMPLE_UPLOAD_ID.EXAMPLE_SIGNATURE' }) },
        responses: responses(200, 'The file is stored and matches', 'File', FILE, ['invalid_request', 'insufficient_scope', 'path_not_allowed', 'upload_incomplete', 'upload_mismatch']),
      },
    },
    '/files': {
      put: {
        operationId: 'uploadDirect',
        summary: 'Upload directly (small files)',
        'x-scope': 'upload',
        description: `Sends the file through the API in one request, up to ${LIMITS.directMaxBytes} bytes (4 MB). Use it only when your network blocks \`*.r2.cloudflarestorage.com\`. Bodies over about 4.5 MB are refused by the hosting platform before they reach the API, so that 413 may not use the JSON error format.`,
        parameters: [
          pathParam,
          { name: 'X-Content-SHA256', in: 'header', required: true, description: 'SHA-256 of the body, in hexadecimal.', schema: ref('Sha256'), example: SHA },
        ],
        requestBody: { required: true, description: 'The raw file bytes. The Content-Type header is stored with the file.', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } },
        responses: responses(201, 'File stored', 'File', { ...FILE, size: 4 }, ['invalid_request', 'invalid_path', 'checksum_mismatch', 'insufficient_scope', 'path_not_allowed', 'path_exists', 'file_too_large']),
      },
      get: {
        operationId: 'listFiles',
        summary: 'List files',
        'x-scope': 'list',
        description: 'Lists files in path order, including subfolders. While `nextCursor` is not null, pass it as `cursor` to get the next page. A page can hold fewer files than `limit`.',
        parameters: [
          { name: 'prefix', in: 'query', description: 'Only paths that start with this. Must be inside the token prefix, which is the default.', schema: { type: 'string' }, example: 'backups/picloud/2026-' },
          { name: 'limit', in: 'query', description: 'Files per page.', schema: { type: 'integer', minimum: 1, maximum: LIMITS.listMax, default: LIMITS.listDefault } },
          { name: 'cursor', in: 'query', description: '`nextCursor` from the previous page.', schema: { type: 'string' } },
        ],
        responses: responses(
          200,
          'One page of files',
          'FileList',
          { prefix: 'backups/picloud/', files: [{ path: PATH, size: FILE.size, lastModified: FILE.lastModified }], nextCursor: null },
          ['invalid_request', 'invalid_path', 'insufficient_scope', 'path_not_allowed'],
        ),
      },
      delete: {
        operationId: 'deleteFile',
        summary: 'Delete a file',
        'x-scope': 'delete',
        description: "Moves the file to the drive's Trash. The owner can restore it from the app. It uses storage until the Trash is emptied.",
        parameters: [pathParam],
        responses: responses(200, 'File moved to Trash', 'Deleted', { path: PATH, trashed: true }, ['invalid_path', 'insufficient_scope', 'path_not_allowed', 'file_not_found']),
      },
    },
    '/files/metadata': {
      get: {
        operationId: 'getFile',
        summary: 'Get file metadata',
        'x-scope': 'list',
        description: '`sha256` is null for files that were not uploaded through this API, and for files that were moved, renamed or restored from Trash in the app.',
        parameters: [pathParam],
        responses: responses(200, 'File details', 'File', FILE, ['invalid_path', 'insufficient_scope', 'path_not_allowed', 'file_not_found']),
      },
    },
    '/files/download-url': {
      post: {
        operationId: 'createDownloadUrl',
        summary: 'Get a download URL',
        'x-scope': 'download',
        description: `Returns a URL that works for ${LIMITS.downloadUrlSeconds / 60} minutes. Anyone who has the URL can use it during that time, so treat it like a password.`,
        requestBody: { required: true, content: json(ref('DownloadRequest'), { path: PATH }) },
        responses: responses(
          200,
          'Download URL created',
          'Download',
          { url: 'https://example.r2.cloudflarestorage.com/example-bucket/EXAMPLE?X-Amz-Signature=EXAMPLE', expiresAt: '2026-01-31T03:05:00.000Z', file: FILE },
          ['invalid_request', 'invalid_path', 'insufficient_scope', 'path_not_allowed', 'file_not_found'],
        ),
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', description: 'A token created on the API tokens page. Tokens start with `r2d_`.' } },
    headers: {
      RequestId: { description: 'Identifies this request. Also in the body of every error.', schema: { type: 'string' } },
      RetryAfter: { description: 'Seconds to wait before retrying.', schema: { type: 'integer' } },
    },
    schemas: {
      FilePath: { type: 'string', maxLength: LIMITS.maxPathBytes, description: `Up to ${LIMITS.maxPathBytes} bytes of UTF-8. No leading slash, "..", backslash, percent sign, double quote or control characters.` },
      Sha256: { type: 'string', pattern: '^[A-Fa-f0-9]{64}$' },
      Token: {
        type: 'object',
        required: ['name', 'scopes', 'prefix', 'expiresAt'],
        properties: { name: { type: 'string' }, scopes: { type: 'array', items: { enum: TOKEN_SCOPES } }, prefix: { type: 'string' }, expiresAt: { type: ['string', 'null'], format: 'date-time' } },
      },
      UploadRequest: {
        type: 'object',
        required: ['path', 'size', 'sha256'],
        properties: {
          path: ref('FilePath'),
          size: { type: 'integer', minimum: 1, maximum: LIMITS.maxFileBytes, description: 'Exact file size in bytes.' },
          sha256: { ...ref('Sha256'), description: 'SHA-256 of the file, in hexadecimal.' },
          contentType: { type: 'string', maxLength: 100, default: 'application/octet-stream', description: 'MIME type to store.' },
        },
      },
      Upload: {
        type: 'object',
        required: ['uploadId', 'path', 'method', 'url', 'headers', 'expiresAt'],
        properties: { uploadId: { type: 'string' }, path: ref('FilePath'), method: { const: 'PUT' }, url: { type: 'string', format: 'uri' }, headers: { type: 'object', additionalProperties: { type: 'string' } }, expiresAt: { type: 'string', format: 'date-time' } },
      },
      CompleteRequest: { type: 'object', required: ['uploadId'], properties: { uploadId: { type: 'string', description: '`uploadId` from the upload request.' } } },
      DownloadRequest: { type: 'object', required: ['path'], properties: { path: { ...ref('FilePath'), description: 'Full file path, inside the token prefix.' } } },
      File: {
        type: 'object',
        required: ['path', 'size', 'contentType', 'sha256', 'lastModified'],
        properties: { path: ref('FilePath'), size: { type: 'integer' }, contentType: { type: 'string' }, sha256: { type: ['string', 'null'] }, lastModified: { type: ['string', 'null'], format: 'date-time' } },
      },
      FileList: {
        type: 'object',
        required: ['prefix', 'files', 'nextCursor'],
        properties: {
          prefix: { type: 'string' },
          files: { type: 'array', items: { type: 'object', required: ['path', 'size', 'lastModified'], properties: { path: { type: 'string' }, size: { type: 'integer' }, lastModified: { type: 'string', format: 'date-time' } } } },
          nextCursor: { type: ['string', 'null'] },
        },
      },
      Deleted: { type: 'object', required: ['path', 'trashed'], properties: { path: ref('FilePath'), trashed: { const: true } } },
      Download: { type: 'object', required: ['url', 'expiresAt', 'file'], properties: { url: { type: 'string', format: 'uri' }, expiresAt: { type: 'string', format: 'date-time' }, file: ref('File') } },
      Error: {
        type: 'object',
        required: ['error'],
        properties: { error: { type: 'object', required: ['code', 'message', 'requestId'], properties: { code: { enum: Object.keys(ERRORS) }, message: { type: 'string' }, requestId: { type: 'string' } } } },
      },
    },
  },
};
