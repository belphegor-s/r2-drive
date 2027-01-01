import NextAuth from 'next-auth';
import { authOptions } from '@/lib/auth';
import { endStepCookie } from '@/lib/loginStep';

const handler = NextAuth(authOptions);

async function POST(req, context) {
  const res = await handler(req, context);
  // Signed in: the proof of the password has done its job.
  const signedIn = res.headers.getSetCookie().some((c) => /session-token(\.\d+)?=[^;]/.test(c));
  if (signedIn && new URL(req.url).pathname.endsWith('/callback/credentials')) res.headers.append('Set-Cookie', endStepCookie());
  return res;
}

export { handler as GET, POST };
