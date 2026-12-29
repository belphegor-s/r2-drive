// File operations behind /api/v1. Every function takes an authenticated token
// and authorizes the path against its prefix before touching R2.
import crypto from 'crypto';
import { HeadObjectCommand, GetObjectCommand, PutObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { r2Client } from '../r2/client';
import { resolveScope } from '../r2/scope';
import { isFolderMarker } from '../r2/keys';
import { trashKeys } from '../r2/trash';
import { invalidateUsageCache } from '../r2/usage';
import { sign, verify } from '../sign-token';
import { ApiError } from './errors';
import { LIMITS } from './config';
import { authorizeFilePath, validateListPrefix, assertInsidePrefix } from './paths';
import { isNotFound, isPreconditionFailed } from './store';

const SHA256_RE = /^[a-f0-9]{64}$/i;
const CONTENT_TYPE_RE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*(; ?[a-z0-9-]+=[a-z0-9_.+-]+)?$/i;
const DEFAULT_CONTENT_TYPE = 'application/octet-stream';

const drive = () => resolveScope('private');
const keyFor = (path) => `${drive().rootPrefix}/${path}`;
const hexToBase64 = (hex) => Buffer.from(hex, 'hex').toString('base64');
const base64ToHex = (b64) => (b64 ? Buffer.from(b64, 'base64').toString('hex') : null);

function requireSha256(value) {
  if (typeof value !== 'string' || !SHA256_RE.test(value)) {
    throw new ApiError('invalid_request', 'SHA-256 must be 64 hexadecimal characters.');
  }
  return value.toLowerCase();
}

function requireContentType(value) {
  const type = value ?? DEFAULT_CONTENT_TYPE;
  if (typeof type !== 'string' || type.length > 100 || !CONTENT_TYPE_RE.test(type)) {
    throw new ApiError('invalid_request', 'Content type is not valid.');
  }
  return type;
}

async function headFile(path) {
  try {
    return await r2Client.send(new HeadObjectCommand({ Bucket: drive().bucket, Key: keyFor(path), ChecksumMode: 'ENABLED' }));
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

function describe(path, head) {
  return {
    path,
    size: head.ContentLength ?? 0,
    contentType: head.ContentType || DEFAULT_CONTENT_TYPE,
    sha256: base64ToHex(head.ChecksumSHA256),
    lastModified: head.LastModified ? new Date(head.LastModified).toISOString() : null,
  };
}

// ─── Upload IDs ──────────────────────────────────────────────────────────────
// An upload ID is the original request, signed. "Complete" can then check the
// stored file against what was declared without keeping any state.
const signingInput = (payload) => `api-upload:v1:${payload}`;

function encodeUploadId(data) {
  if (!process.env.NEXTAUTH_SECRET) throw new Error('NEXTAUTH_SECRET is not set');
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${payload}.${sign(signingInput(payload))}`;
}

function decodeUploadId(uploadId, token) {
  const invalid = () => new ApiError('invalid_request', 'The upload ID is not valid for this token, or it has expired.');
  const [payload, signature, extra] = typeof uploadId === 'string' ? uploadId.split('.') : [];
  if (!process.env.NEXTAUTH_SECRET || !payload || extra !== undefined || !verify(signingInput(payload), signature)) throw invalid();
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (data.token !== token.id || data.expires <= Date.now()) throw invalid();
  return data;
}

// ─── Operations ──────────────────────────────────────────────────────────────
export async function createUpload(token, input) {
  const path = authorizeFilePath(input.path, token);
  const sha256 = requireSha256(input.sha256);
  const contentType = requireContentType(input.contentType);
  const { size } = input;
  if (!Number.isSafeInteger(size) || size < 1) throw new ApiError('invalid_request', 'Size must be a whole number of bytes, at least 1.');
  if (size > LIMITS.maxFileBytes) throw new ApiError('file_too_large', `The largest allowed file is ${LIMITS.maxFileBytes} bytes.`);
  // An early, friendly 409. The guarantee is If-None-Match below, which R2 checks atomically.
  if (await headFile(path)) throw new ApiError('path_exists');

  // All of these are signed, so R2 rejects the PUT if any is changed or left out.
  const headers = {
    'Content-Type': contentType,
    'If-None-Match': '*',
    'x-amz-checksum-sha256': hexToBase64(sha256),
  };
  const signedHeaders = new Set(['content-length', ...Object.keys(headers).map((h) => h.toLowerCase())]);
  const now = Date.now();
  const url = await getSignedUrl(
    r2Client,
    new PutObjectCommand({
      Bucket: drive().bucket,
      Key: keyFor(path),
      ContentLength: size,
      ContentType: contentType,
      IfNoneMatch: '*',
      ChecksumSHA256: headers['x-amz-checksum-sha256'],
    }),
    { expiresIn: LIMITS.uploadUrlSeconds, signableHeaders: signedHeaders, unhoistableHeaders: signedHeaders },
  );

  return {
    uploadId: encodeUploadId({ token: token.id, path, size, sha256, expires: now + LIMITS.uploadIdSeconds * 1000 }),
    path,
    method: 'PUT',
    url,
    headers,
    expiresAt: new Date(now + LIMITS.uploadUrlSeconds * 1000).toISOString(),
  };
}

export async function completeUpload(token, uploadId) {
  const expected = decodeUploadId(uploadId, token);
  const path = authorizeFilePath(expected.path, token);
  const head = await headFile(path);
  if (!head) throw new ApiError('upload_incomplete');
  const file = describe(path, head);
  if (file.size !== expected.size || file.sha256 !== expected.sha256) throw new ApiError('upload_mismatch');
  invalidateUsageCache();
  return file;
}

/** Cheap checks to run before the body is read. */
export function prepareDirectUpload(token, { path, sha256, contentType }) {
  return { path: authorizeFilePath(path, token), sha256: requireSha256(sha256), contentType: requireContentType(contentType) };
}

export async function directUpload({ path, sha256, contentType }, body) {
  if (body.length < 1) throw new ApiError('invalid_request', 'The body is empty.');
  if (crypto.createHash('sha256').update(body).digest('hex') !== sha256) throw new ApiError('checksum_mismatch');
  try {
    await r2Client.send(
      new PutObjectCommand({
        Bucket: drive().bucket,
        Key: keyFor(path),
        Body: body,
        ContentType: contentType,
        IfNoneMatch: '*',
        ChecksumSHA256: hexToBase64(sha256),
      }),
    );
  } catch (err) {
    if (isPreconditionFailed(err)) throw new ApiError('path_exists');
    throw err;
  }
  invalidateUsageCache();
  return { path, size: body.length, contentType, sha256, lastModified: new Date().toISOString() };
}

export async function listFiles(token, { prefix, limit, cursor }) {
  const filter = prefix ? assertInsidePrefix(validateListPrefix(prefix), token.prefix) : token.prefix;
  const max = limit === null || limit === undefined ? LIMITS.listDefault : Number(limit);
  if (!Number.isInteger(max) || max < 1 || max > LIMITS.listMax) {
    throw new ApiError('invalid_request', `Limit must be between 1 and ${LIMITS.listMax}.`);
  }

  // The cursor is just the last key seen. `Prefix` still bounds the results, so
  // a tampered cursor cannot reveal anything outside the token's prefix.
  let startAfter;
  if (cursor) {
    startAfter = Buffer.from(cursor, 'base64url').toString('utf8');
    if (!startAfter.startsWith(filter)) throw new ApiError('invalid_request', 'The cursor does not belong to this prefix.');
  }

  const root = `${drive().rootPrefix}/`;
  const res = await r2Client.send(
    new ListObjectsV2Command({
      Bucket: drive().bucket,
      Prefix: `${root}${filter}`,
      MaxKeys: max,
      ...(startAfter ? { StartAfter: `${root}${startAfter}` } : {}),
    }),
  );
  const objects = res.Contents || [];
  return {
    prefix: filter,
    files: objects
      .filter((obj) => !isFolderMarker(obj.Key))
      .map((obj) => ({ path: obj.Key.slice(root.length), size: obj.Size, lastModified: new Date(obj.LastModified).toISOString() })),
    nextCursor: res.IsTruncated && objects.length ? Buffer.from(objects.at(-1).Key.slice(root.length)).toString('base64url') : null,
  };
}

export async function getMetadata(token, rawPath) {
  const path = authorizeFilePath(rawPath, token);
  const head = await headFile(path);
  if (!head) throw new ApiError('file_not_found');
  return describe(path, head);
}

export async function createDownloadUrl(token, rawPath) {
  const file = await getMetadata(token, rawPath);
  const filename = encodeURIComponent(file.path.split('/').pop()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const now = Date.now();
  const url = await getSignedUrl(
    r2Client,
    new GetObjectCommand({
      Bucket: drive().bucket,
      Key: keyFor(file.path),
      ResponseContentDisposition: `attachment; filename*=UTF-8''${filename}`,
    }),
    { expiresIn: LIMITS.downloadUrlSeconds },
  );
  return { url, expiresAt: new Date(now + LIMITS.downloadUrlSeconds * 1000).toISOString(), file };
}

/** Moves the file to the drive's trash, like deleting it in the UI. */
export async function deleteFile(token, rawPath) {
  const { path } = await getMetadata(token, rawPath);
  await trashKeys({ bucket: drive().bucket, rootPrefix: drive().rootPrefix, keys: [keyFor(path)] });
  invalidateUsageCache();
  return { path, trashed: true };
}
