import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../../shared/errors';
import type { StaffUser } from './auth.repository';
import type { AuthService } from './auth.service';
import { readSessionToken } from './session-cookie';

// Adds req.staff to Express's Request type: the logged-in user, set below.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- how Express types are extended
  namespace Express {
    interface Request {
      staff?: StaffUser;
    }
  }
}

// Lets a request through only with a valid session cookie, and puts its user on req.staff.
// Every request looks the session up in the database: a logout, an expired session or a
// deactivated user takes effect on the very next request.
export function requireLogin(auth: AuthService): RequestHandler {
  return async (req, _res, next) => {
    const token = readSessionToken(req);
    const user = token ? await auth.findUserBySession(token) : undefined;
    if (!user) {
      throw new UnauthorizedError();
    }
    req.staff = user;
    next();
  };
}

// The logged-in user's id, for the audit log: controllers pass it to the services.
// requireLogin has set req.staff; the check only keeps TypeScript (and a wrongly wired
// route) honest.
export function staffIdOf(req: Request): string {
  if (!req.staff) {
    throw new UnauthorizedError();
  }
  return req.staff.id;
}
