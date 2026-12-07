import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { UnauthorizedError } from '../errors';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// Every /api request must send the key in the X-API-Key header.
export function apiKeyAuth(apiKey: string): RequestHandler {
  const expected = sha256(apiKey);

  return (req, _res, next) => {
    const received = req.header('x-api-key');

    // timingSafeEqual takes the same time whether the first or the last character
    // is wrong. With a normal === an attacker could measure response times and
    // guess the key one character at a time.
    // It needs two buffers of the same length, so both sides are hashed first.
    if (!received || !timingSafeEqual(sha256(received), expected)) {
      return next(new UnauthorizedError());
    }

    next();
  };
}
