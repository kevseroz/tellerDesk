import type { RequestHandler } from 'express';
import { ForbiddenError } from '../errors';

// Reading data can't hurt; these methods must never change anything.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// CSRF protection: refuses requests that CHANGE something when a browser says another
// website started them. The session cookie is SameSite=Lax, which already stops most of
// these. This check covers what Lax lets through (for example a sibling subdomain, which
// counts as the "same site") and older browsers.
//
// Browsers add these headers themselves, and a page's JavaScript can't change them.
export const sameOriginOnly: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  // Every current browser sends Sec-Fetch-Site: same-origin, same-site, cross-site or none
  // (none = the user typed the address).
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite) {
    return fetchSite === 'same-origin' || fetchSite === 'none' ? next() : next(crossOrigin());
  }

  // Older browsers: compare the Origin header with the address the request was sent to.
  const origin = req.get('origin');
  if (origin && !hasHost(origin, req.get('host'))) {
    return next(crossOrigin());
  }

  // Neither header: the request doesn't come from a browser (curl, a script, the tests).
  // CSRF needs a victim's browser, so there is nothing to protect against.
  next();
};

function hasHost(origin: string, host: string | undefined): boolean {
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // "null" (a sandboxed page) or not a URL
  }
}

function crossOrigin(): ForbiddenError {
  return new ForbiddenError(
    'CROSS_ORIGIN_REQUEST',
    'Requests that change data must come from this site',
  );
}
