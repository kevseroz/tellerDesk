import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { TooManyRequestsError } from '../../shared/errors';

export const LOGIN_ATTEMPTS = 10;
const WINDOW_MINUTES = 15;

// Against password guessing: at most 10 failed logins per IP address in 15 minutes.
// Successful logins don't count, so a busy branch behind one IP isn't locked out.
// The counts are kept in memory, per API process (see ARCHITECTURE.md).
export function loginRateLimit(): RequestHandler {
  return rateLimit({
    windowMs: WINDOW_MINUTES * 60 * 1000,
    limit: LOGIN_ATTEMPTS,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8', // RateLimit and Retry-After headers
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(
        new TooManyRequestsError(`Too many failed logins. Try again in ${WINDOW_MINUTES} minutes.`),
      );
    },
  });
}
