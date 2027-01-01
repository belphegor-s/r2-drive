import { clientIp } from '@/lib/api/rateLimit';
import { assertLoginConfigured, passwordMatches } from '@/lib/credentials';
import { LoginError, countAttempt } from '@/lib/loginGuard';
import { STEP_SECONDS, startStepCookie } from '@/lib/loginStep';

export const dynamic = 'force-dynamic';

const reply = (status, body, headers) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// Login step 1. Step 2 is NextAuth's own credentials callback (lib/auth.js). This sits
// beside it so the Vercel Firewall rule on /api/auth/callback covers both.
export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Invalid' });
  }

  try {
    assertLoginConfigured();
    await countAttempt(clientIp(req));
    if (!passwordMatches(body?.username, body?.password)) return reply(401, { error: 'Invalid' });
    return reply(200, { expiresIn: STEP_SECONDS }, { 'Set-Cookie': startStepCookie() });
  } catch (err) {
    if (err instanceof LoginError) return reply(429, { error: err.message });
    console.error('login error:', err?.name);
    return reply(503, { error: 'Unavailable' });
  }
}
