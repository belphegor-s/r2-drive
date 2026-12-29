import { apiRoute, readJsonBody } from '@/lib/api/handler';
import { completeUpload } from '@/lib/api/files';

export const dynamic = 'force-dynamic';

export const { GET, POST, PUT, PATCH, DELETE } = apiRoute({
  POST: { scope: 'upload', run: async ({ req, token }) => ({ body: await completeUpload(token, (await readJsonBody(req)).uploadId) }) },
});
