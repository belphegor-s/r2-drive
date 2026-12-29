import { apiRoute, readJsonBody } from '@/lib/api/handler';
import { createUpload } from '@/lib/api/files';

export const dynamic = 'force-dynamic';

export const { GET, POST, PUT, PATCH, DELETE } = apiRoute({
  POST: { scope: 'upload', run: async ({ req, token }) => ({ status: 201, body: await createUpload(token, await readJsonBody(req)) }) },
});
