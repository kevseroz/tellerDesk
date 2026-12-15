import type { CookieOptions, Request } from 'express';
import { parseCookie } from 'cookie';

export const SESSION_COOKIE = 'tellerdesk_session';

// httpOnly: JavaScript in the page can't read the cookie, so an XSS bug can't steal it.
// secure: the browser sends it over HTTPS only. Off only for local plain-HTTP setups
//   (COOKIE_SECURE=false), because Safari drops Secure cookies on http://localhost.
// sameSite lax: the browser doesn't send it with requests that other sites start
//   (a form posted from evil.example), except plain link clicks (GET), which change nothing.
// path /api: only API requests need it, not the pages, scripts and images.
export function sessionCookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'lax', path: '/api' };
}

export function readSessionToken(req: Request): string | undefined {
  return parseCookie(req.headers.cookie ?? '')[SESSION_COOKIE];
}
