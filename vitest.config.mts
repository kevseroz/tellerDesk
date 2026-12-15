import { defineConfig } from 'vitest/config';

// The integration tests always use the separate tellerdesk_test database
// (created by docker/postgres/init), never the development database.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://tellerdesk:tellerdesk@localhost:5432/tellerdesk_test';

export default defineConfig({
  test: {
    projects: [
      {
        // Fast tests, no database needed.
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        // Tests against a real Postgres (docker compose must be running).
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/integration/global-setup.ts'],
          // Set on process.env before the tests start. dotenv never overrides
          // variables that are already set, so these win over the .env file.
          env: {
            NODE_ENV: 'test',
            DATABASE_URL: TEST_DATABASE_URL,
            API_KEY: 'test-api-key-0123456789',
            LOG_LEVEL: 'silent',
          },
        },
      },
    ],
  },
});
