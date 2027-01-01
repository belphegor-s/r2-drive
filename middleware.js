import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { buildCsp } from '@/lib/csp.mjs';

const CSP = 'Content-Security-Policy';

// Drive URLs are shareable and bookmarkable, so an unauthenticated hit on one
// must come back to it after login rather than dumping the user at the root.
// The layout's `getServerSession` guard still enforces auth — this only exists
// to carry the destination, which a server layout cannot see.
async function loginRedirect(req) {
  if (!/^\/upload(\/|$)/.test(req.nextUrl.pathname)) return null;
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (token) return null;
  } catch {
    // Never lock anyone out on a token-read failure; the layout decides.
    return null;
  }

  const url = req.nextUrl.clone();
  const next = `${req.nextUrl.pathname}${req.nextUrl.search}`;
  url.pathname = '/login';
  url.search = `next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(url);
}

export async function middleware(req) {
  const csp = buildCsp({ nonce: btoa(crypto.randomUUID()), dev: process.env.NODE_ENV === 'development' });

  let res = await loginRedirect(req);
  if (!res) {
    // Next takes the nonce for its own scripts from the request header.
    const headers = new Headers(req.headers);
    headers.set(CSP, csp);
    res = NextResponse.next({ request: { headers } });
  }
  res.headers.set(CSP, csp);
  return res;
}

// Pages only. Must stay the exact complement of the CSP `source` in next.config.mjs.
export const config = { matcher: ['/((?!api/|_next/|.*\\.[^/]*$).*)'] };
