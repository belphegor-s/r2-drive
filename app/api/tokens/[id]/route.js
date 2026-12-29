import { respond } from '@/lib/api/handler';
import { requireSession } from '@/lib/api/session';
import { revokeToken } from '@/lib/api/tokens';

export const dynamic = 'force-dynamic';

export const DELETE = (req, { params }) =>
  respond(async () => {
    await requireSession();
    const { id } = await params;
    return { body: { token: await revokeToken(id) } };
  });
