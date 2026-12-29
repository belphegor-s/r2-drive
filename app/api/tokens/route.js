import { respond, readJsonBody } from '@/lib/api/handler';
import { requireSession } from '@/lib/api/session';
import { createToken, listTokens } from '@/lib/api/tokens';

export const dynamic = 'force-dynamic';

export const GET = () =>
  respond(async () => {
    await requireSession();
    return { body: { tokens: await listTokens() } };
  });

export const POST = (req) =>
  respond(async () => {
    await requireSession();
    return { status: 201, body: await createToken(await readJsonBody(req)) };
  });
