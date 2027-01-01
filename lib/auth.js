import CredentialsProvider from 'next-auth/providers/credentials';
import { decode } from 'next-auth/jwt';
import { clientIp } from './api/rateLimit';
import { assertLoginConfigured, credentialVersion } from './credentials';
import { LoginError, clearAttempts, consumeCode } from './loginGuard';
import { hasPassedPassword } from './loginStep';
import { safeEqual } from './safeEqual';

const SESSION_DAYS = 7;

// Login step 2. Step 1, the password, is app/api/auth/callback/password.
async function authorize(credentials, req) {
  try {
    assertLoginConfigured();
    const headers = new Headers(req?.headers);
    // Costs no R2 operation, and nobody can guess codes without the password.
    if (!hasPassedPassword(headers.get('cookie'))) throw new LoginError('Expired');
    if (!(await consumeCode(String(credentials?.otp ?? ''), process.env.TOTP_SECRET))) return null;

    // The login is already valid; failing to reset the counter must not undo it.
    await clearAttempts(clientIp({ headers })).catch(() => {});
    return { id: '1', name: 'ayush', email: 'hello@ayushsharma.me' };
  } catch (err) {
    if (err instanceof LoginError) throw err;
    // NextAuth puts the message in a URL, so never pass on an internal one.
    console.error('login error:', err?.name);
    throw new LoginError('Unavailable');
  }
}

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        otp: { label: 'Code', type: 'text' },
      },
      authorize,
    }),
  ],
  pages: {
    signIn: '/login',
  },
  session: { strategy: 'jwt', maxAge: SESSION_DAYS * 24 * 60 * 60 },
  jwt: {
    // A session from before a credential change is no session.
    async decode(params) {
      const token = await decode(params);
      return token && safeEqual(token.version, credentialVersion()) ? token : null;
    },
  },
  callbacks: {
    jwt: ({ token, user }) => (user ? { ...token, version: credentialVersion() } : token),
  },
  secret: process.env.NEXTAUTH_SECRET,
};
