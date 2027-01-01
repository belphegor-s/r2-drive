// The single user's credentials, all from env.
import { safeEqual } from './safeEqual';
import { sign } from './sign-token';

export function assertLoginConfigured() {
  const { ADMIN_USERNAME, ADMIN_PASSWORD, TOTP_SECRET, NEXTAUTH_SECRET } = process.env;
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !TOTP_SECRET || !NEXTAUTH_SECRET) throw new Error('Login is not configured');
}

export function passwordMatches(username, password) {
  // Compare both, so timing does not reveal which one was wrong.
  const usernameOk = safeEqual(username, process.env.ADMIN_USERNAME);
  const passwordOk = safeEqual(password, process.env.ADMIN_PASSWORD);
  return usernameOk && passwordOk;
}

/** Changes with any credential. Sessions and half-finished logins carry it, so they end too. */
export const credentialVersion = () =>
  sign(`session:v1:${JSON.stringify([process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD, process.env.TOTP_SECRET])}`).slice(0, 32);
