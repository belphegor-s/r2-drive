import { apiRoute } from '@/lib/api/handler';

export const dynamic = 'force-dynamic';

export const { GET, POST, PUT, PATCH, DELETE } = apiRoute({
  GET: {
    scope: null,
    run: async ({ token }) => ({ body: { name: token.name, scopes: token.scopes, prefix: token.prefix, expiresAt: token.expiresAt } }),
  },
});
