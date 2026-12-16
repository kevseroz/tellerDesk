import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Send the session cookie over HTTPS only. Set to false only for local plain-HTTP setups:
  // Safari refuses Secure cookies from http://localhost.
  COOKIE_SECURE: z.stringbool().default(true),
  // A money request still PENDING after this many minutes is cancelled by the recovery
  // job (FAILED, TIMED_OUT). A normal request takes milliseconds.
  PENDING_TIMEOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(5),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Folder of the built UI (web/dist). Set in the Docker image; in development Vite serves the UI.
  WEB_DIR: z.string().min(1).optional(),
});

// Pure function: takes the env object instead of reading process.env,
// so the tests can pass any values they want.
export function loadConfig(env: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }

  const vars = result.data;
  return {
    env: vars.NODE_ENV,
    port: vars.PORT,
    databaseUrl: vars.DATABASE_URL,
    cookieSecure: vars.COOKIE_SECURE,
    pendingTimeoutMinutes: vars.PENDING_TIMEOUT_MINUTES,
    logLevel: vars.LOG_LEVEL,
    webDir: vars.WEB_DIR,
  };
}

export type Config = ReturnType<typeof loadConfig>;
