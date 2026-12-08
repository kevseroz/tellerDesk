import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// After every test: remove what was rendered, the saved API key and any fake fetch.
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
