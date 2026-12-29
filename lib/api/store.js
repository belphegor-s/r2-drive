// Small JSON documents in the private bucket: API tokens and their counters.
//
// They live under "_system/", outside the "private/" root, so the drive UI and
// every API path (which is always joined onto "private/") cannot reach them.
// R2 is strongly consistent and supports conditional writes, which is all this
// needs — there is no database in this app.
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { r2Client } from '../r2/client';
import { resolveScope } from '../r2/scope';

export const SYSTEM_PREFIX = '_system/';
export const systemBucket = () => resolveScope('private').bucket;

export const httpStatus = (err) => err?.$metadata?.httpStatusCode;
export const isNotFound = (err) => httpStatus(err) === 404 || err?.name === 'NoSuchKey' || err?.name === 'NotFound';
export const isPreconditionFailed = (err) => httpStatus(err) === 412 || err?.name === 'PreconditionFailed';

export async function readJson(key) {
  try {
    const res = await r2Client.send(new GetObjectCommand({ Bucket: systemBucket(), Key: key }));
    return { value: JSON.parse(await res.Body.transformToString()), etag: res.ETag };
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/** Compare-and-swap write: `etag` null means "only if the object does not exist". */
export async function writeJson(key, value, etag) {
  await r2Client.send(
    new PutObjectCommand({
      Bucket: systemBucket(),
      Key: key,
      Body: JSON.stringify(value),
      ContentType: 'application/json',
      ...(etag ? { IfMatch: etag } : { IfNoneMatch: '*' }),
    }),
  );
}
