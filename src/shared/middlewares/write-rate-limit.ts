import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { TooManyRequestsError } from '../errors';

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

// At most `perMinute` requests that change data (POST, PATCH ...) per IP address per
// minute. Reading is not limited. A teller makes a few changes a minute; a script trying
// to fill the public demo with rows makes hundreds.
// The counts are kept in memory, per API process, like the login limit.
export function writeRateLimit(perMinute: number): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: perMinute,
    skip: (req) => READ_METHODS.includes(req.method),
    standardHeaders: 'draft-8', // RateLimit and Retry-After headers
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new TooManyRequestsError('Too many changes from this address. Try again in a minute.'));
    },
  });
}
