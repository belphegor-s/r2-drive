// In-memory R2 with the behaviour the API relies on: conditional writes,
// checksums, ordered listings and copies.
import crypto from 'node:crypto';
import { r2Client } from '@/lib/r2/client';

export const objects = new Map(); // key -> { body, etag, type, sha, modified }
export const calls = [];

const fail = (name, status) => Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } });
const sha = (body) => crypto.createHash('sha256').update(body).digest('base64');

export function store(key, body, type = 'application/octet-stream') {
  const buf = Buffer.from(body);
  const obj = { body: buf, etag: `"${crypto.randomUUID()}"`, type, sha: sha(buf), modified: new Date() };
  objects.set(key, obj);
  return obj;
}

const handlers = {
  PutObjectCommand({ Key, Body, ContentType, IfNoneMatch, IfMatch, ChecksumSHA256 }) {
    const current = objects.get(Key);
    if (IfNoneMatch === '*' && current) throw fail('PreconditionFailed', 412);
    if (IfMatch && current?.etag !== IfMatch) throw fail('PreconditionFailed', 412);
    if (ChecksumSHA256 && ChecksumSHA256 !== sha(Buffer.from(Body))) throw fail('BadDigest', 400);
    return { ETag: store(Key, Body, ContentType).etag };
  },
  GetObjectCommand({ Key }) {
    const obj = objects.get(Key);
    if (!obj) throw fail('NoSuchKey', 404);
    return { ETag: obj.etag, Body: { transformToString: async () => obj.body.toString('utf8') } };
  },
  HeadObjectCommand({ Key }) {
    const obj = objects.get(Key);
    if (!obj) throw fail('NotFound', 404);
    return { ContentLength: obj.body.length, ContentType: obj.type, ChecksumSHA256: obj.sha, LastModified: obj.modified, ETag: obj.etag };
  },
  ListObjectsV2Command({ Prefix, MaxKeys = 1000, StartAfter = '' }) {
    const keys = [...objects.keys()].filter((k) => k.startsWith(Prefix) && k > StartAfter).sort();
    return { IsTruncated: keys.length > MaxKeys, Contents: keys.slice(0, MaxKeys).map((Key) => ({ Key, Size: objects.get(Key).body.length, LastModified: objects.get(Key).modified })) };
  },
  CopyObjectCommand({ Key, CopySource }) {
    const src = objects.get(decodeURIComponent(CopySource).split('/').slice(2).join('/'));
    if (!src) throw fail('NoSuchKey', 404);
    objects.set(Key, src);
    return {};
  },
  DeleteObjectsCommand({ Delete }) {
    Delete.Objects.forEach(({ Key }) => objects.delete(Key));
    return {};
  },
};

r2Client.send = async (command) => {
  const name = command.constructor.name;
  calls.push({ name, key: command.input.Key || command.input.Prefix });
  await new Promise(setImmediate); // let concurrent requests interleave
  if (!handlers[name]) throw new Error(`fake R2: ${name} not implemented`);
  return handlers[name](command.input);
};
