import { getServerSession } from 'next-auth/next';
import { authOptions } from '../auth';
import { ApiError } from './errors';

// Managing tokens needs the real login (password + 2FA). INTERNAL_API_KEY is
// deliberately not accepted: a script key must not be able to mint credentials.
export async function requireSession() {
  if (!(await getServerSession(authOptions))) throw new ApiError('missing_token', 'Sign in to manage API tokens.');
}
