// The time between the two login steps. A correct password earns a signed cookie that
// only allows a 2FA code to be tried, for a few minutes. It is not a session.
import crypto from 'crypto';
import { credentialVersion } from './credentials';
import { sign, verify } from './sign-token';

export const STEP_SECONDS = 5 * 60;

const isHttps = () => Boolean(process.env.VERCEL) || Boolean(process.env.NEXTAUTH_URL?.startsWith('https://'));
// The `__Host-` prefix stops another subdomain from setting the cookie.
const cookieName = () => (isHttps() ? '__Host-login-step' : 'login-step');
const cookie = (value, maxAge) =>
  `${cookieName()}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${isHttps() ? '; Secure' : ''}`;
const signingInput = (id, expires) => `login-step:v1:${id}:${expires}:${credentialVersion()}`;

export function startStepCookie() {
  const id = crypto.randomBytes(16).toString('hex');
  const expires = Date.now() + STEP_SECONDS * 1000;
  return cookie(`${id}.${expires}.${sign(signingInput(id, expires))}`, STEP_SECONDS);
}

export const endStepCookie = () => cookie('', 0);

/** Whether the request proves a recent correct password. The expiry is checked here, not left to the browser. */
export function hasPassedPassword(cookieHeader) {
  const prefix = `${cookieName()}=`;
  const value = (cookieHeader || '').split(/; */).find((c) => c.startsWith(prefix))?.slice(prefix.length);
  const [id, expires, signature, extra] = (value || '').split('.');
  if (!signature || extra !== undefined || !verify(signingInput(id, expires), signature)) return false;
  return Number(expires) > Date.now();
}
