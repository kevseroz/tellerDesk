import argon2 from 'argon2';

// argon2id: the first choice in the OWASP password storage guide. It is slow on purpose
// and needs a lot of memory (64 MiB per hash with these defaults), so guessing passwords
// from a stolen hash is expensive even with GPUs. The salt and the settings are stored
// inside the hash string, so a later change of settings still verifies old hashes.
export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password);
}
