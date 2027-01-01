import { NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { requireAuthAndScope } from '@/lib/r2/guard';
import { r2Client } from '@/lib/r2/client';
import { normalizePrefix, uuidPrefixedFilename, safeSegment, ensureRootPrefixed, isReservedRelPath } from '@/lib/r2/keys';
import { invalidateUsageCache } from '@/lib/r2/usage';

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB
const SIGNED_HEADERS = new Set(['content-type', 'content-length']);

export async function POST(req, { params }) {
  const { scope: scopeName } = await params;
  const { error, scope } = await requireAuthAndScope(req, scopeName);
  if (error) return error;

  try {
    const { prefix, files } = await req.json();

    if (!Array.isArray(files)) {
      return NextResponse.json({ error: 'Files array is required' }, { status: 400 });
    }

    const cleanedBase = normalizePrefix(prefix);
    if (isReservedRelPath(cleanedBase)) {
      return NextResponse.json({ error: 'That location is reserved' }, { status: 400 });
    }

    for (const file of files) {
      if (!Number.isSafeInteger(file?.size) || file.size < 0) {
        return NextResponse.json({ error: 'Every file needs its size in bytes' }, { status: 400 });
      }
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ error: `File "${file.filename}" exceeds 100MB limit.` }, { status: 413 });
      }
      // A dropped folder brings its own path, so the base check above is not enough.
      if (isReservedRelPath([cleanedBase, file.relativePath].filter(Boolean).join('/'))) {
        return NextResponse.json({ error: 'That location is reserved' }, { status: 400 });
      }
    }

    const presignedData = await Promise.all(
      files.map(async (file) => {
        const { filename, relativePath, mimeType, size } = file;

        // Compute folder portion
        const relParts = (relativePath || '').split('/').filter(Boolean);
        relParts.pop(); // drop filename portion
        const subFolder = relParts.map(safeSegment).filter(Boolean).join('/');

        const folderRel = [cleanedBase, subFolder].filter(Boolean).join('/');
        const folderAbs = folderRel ? `${scope.rootPrefix}/${folderRel}` : scope.rootPrefix;
        const key = `${folderAbs}/${uuidPrefixedFilename(filename)}`;
        ensureRootPrefixed(key, scope.rootPrefix);

        const command = new PutObjectCommand({
          Bucket: scope.bucket,
          Key: key,
          ContentType: mimeType,
          ContentLength: size,
          // Explicitly disable flexible checksums in newer SDK versions
          ChecksumAlgorithm: undefined,
        });

        const url = await getSignedUrl(r2Client, command, {
          expiresIn: 3600,
          // R2 rejects the PUT if either differs, so the size limit cannot be bypassed.
          signableHeaders: SIGNED_HEADERS,
          unhoistableHeaders: SIGNED_HEADERS,
        });

        return {
          url,
          key,
          filename,
          relativePath,
          acl: scope.acl,
        };
      })
    );

    // Bytes land in R2 via the presigned PUTs, so the cached usage snapshot is
    // stale the moment these URLs are handed out.
    invalidateUsageCache();

    return NextResponse.json({ files: presignedData });
  } catch (err) {
    console.error('Presign error:', err);
    return NextResponse.json({ error: 'Failed to generate presigned URLs' }, { status: 500 });
  }
}
