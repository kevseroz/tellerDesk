import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors';
import type { StaffRole } from './auth.repository';

// The one place where roles are checked. A route that only some roles may use says so
// where it is defined: router.patch('/accounts/:id/status', requireRole('ADMIN'), ...).
// Every other route under /api is open to any logged-in staff user.
//
// requireLogin runs first and sets req.staff. 401 = not logged in, 403 = logged in but
// this role may not do it.
export function requireRole(...roles: StaffRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.staff) {
      throw new UnauthorizedError();
    }
    if (!roles.includes(req.staff.role)) {
      throw new ForbiddenError('FORBIDDEN', 'Your role is not allowed to do this. Ask an admin.');
    }
    next();
  };
}
