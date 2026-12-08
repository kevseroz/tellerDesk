import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // web/ is the React app, with its own ESLint config (web/eslint.config.js).
  { ignores: ['dist', 'coverage', 'node_modules', 'web'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // A parameter starting with "_" is unused on purpose. Example: Express only
      // treats a middleware as an error handler if it has 4 parameters (err, req, res, _next).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  // Must be last: turns off style rules that Prettier already handles.
  prettier,
);
