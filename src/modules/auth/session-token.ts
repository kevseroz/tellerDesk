import { createHash, randomBytes } from 'node:crypto';

// 32 random bytes = 256 bits: impossible to guess. base64url is safe inside a cookie.
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

// The database keeps only this hash. A fast hash is enough here (unlike for passwords):
// the token is long and random, so there is nothing to guess from the hash.
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
