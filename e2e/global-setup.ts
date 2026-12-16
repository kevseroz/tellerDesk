import { compose, usesOwnStack } from './stack';

// Runs once before all tests: builds and starts the stack, and waits until the API
// container is healthy (its /health answers, so migrations and the seed are done).
export default function globalSetup() {
  if (!usesOwnStack) return;
  // A run that was stopped half-way can leave its stack behind: start from nothing.
  compose('down', '--volumes', '--remove-orphans');
  compose('up', '--detach', '--build', '--wait');
}
