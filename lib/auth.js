import CredentialsProvider from 'next-auth/providers/credentials';
import { decode } from 'next-auth/jwt';
import { clientIp } from './api/rateLimit';
import { LoginError, clearAttempts, consumeCode, countAttempt } from './loginGuard';
import { safeEqual } from './safeEqual';
import { sign } from './sign-token';

const SESSION_DAYS = 7;

// Carried by every session and checked on each use, so changing the username,
// password or 2FA secret signs out every device.
const credentialVersion = () =>
  sign(`session:v1:${JSON.stringify([process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD, process.env.TOTP_SECRET])}`).slice(0, 32);

async function authorize(credentials, req) {
  const { username, password, otp } = credentials || {};
  const { ADMIN_USERNAME, ADMIN_PASSWORD, TOTP_SECRET, NEXTAUTH_SECRET } = process.env;

  try {
    if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !TOTP_SECRET || !NEXTAUTH_SECRET) throw new Error('Login is not configured');

    const ip = clientIp({ headers: new Headers(req?.headers) });
    await countAttempt(ip);

    // Compare both, so timing does not reveal which one was wrong.
    const usernameOk = safeEqual(username, ADMIN_USERNAME);
    const passwordOk = safeEqual(password, ADMIN_PASSWORD);
    if (!usernameOk || !passwordOk) return null;
    if (!(await consumeCode(String(otp ?? ''), TOTP_SECRET))) return null;

    // The login is already valid; failing to reset the counter must not undo it.
    await clearAttempts(ip).catch(() => {});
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
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' },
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
