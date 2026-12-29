import { apiRoute } from '@/lib/api/handler';
import { getMetadata } from '@/lib/api/files';

export const dynamic = 'force-dynamic';

export const { GET, POST, PUT, PATCH, DELETE } = apiRoute({
  GET: { scope: 'list', run: async ({ token, query }) => ({ body: await getMetadata(token, query.get('path')) }) },
});
