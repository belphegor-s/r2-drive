import { apiRoute, readJsonBody } from '@/lib/api/handler';
import { createDownloadUrl } from '@/lib/api/files';

export const dynamic = 'force-dynamic';

export const { GET, POST, PUT, PATCH, DELETE } = apiRoute({
  POST: { scope: 'download', run: async ({ req, token }) => ({ body: await createDownloadUrl(token, (await readJsonBody(req)).path) }) },
});
