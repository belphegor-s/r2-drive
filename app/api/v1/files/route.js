import { apiRoute, readBody } from '@/lib/api/handler';
import { LIMITS } from '@/lib/api/config';
import { listFiles, prepareDirectUpload, directUpload, deleteFile } from '@/lib/api/files';

export const dynamic = 'force-dynamic';

export const { GET, POST, PUT, PATCH, DELETE } = apiRoute({
  GET: {
    scope: 'list',
    run: async ({ token, query }) => ({
      body: await listFiles(token, { prefix: query.get('prefix'), limit: query.get('limit'), cursor: query.get('cursor') }),
    }),
  },
  PUT: {
    scope: 'upload',
    run: async ({ req, token, query }) => {
      const upload = prepareDirectUpload(token, {
        path: query.get('path'),
        sha256: req.headers.get('x-content-sha256'),
        contentType: req.headers.get('content-type') ?? undefined,
      });
      const body = await readBody(req, LIMITS.directMaxBytes, 'file_too_large');
      return { status: 201, body: await directUpload(upload, body) };
    },
  },
  DELETE: { scope: 'delete', run: async ({ token, query }) => ({ body: await deleteFile(token, query.get('path')) }) },
});
