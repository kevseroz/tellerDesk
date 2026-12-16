import { compose, usesOwnStack } from './stack';

// Runs once after all tests: stops the stack and deletes its database volume.
export default function globalTeardown() {
  if (!usesOwnStack) return;
  compose('down', '--volumes');
}
