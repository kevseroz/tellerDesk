import { createApp } from './app';
import { config } from './config';
import { createPendingRecovery } from './container';
import { createDb } from './db/knex';
import { RECOVERY_INTERVAL_MS } from './modules/transactions/pending-recovery';
import { createLogger } from './shared/logger';
import { repeatEvery } from './shared/repeat';

const logger = createLogger(config.logLevel);
const db = createDb(config.databaseUrl);
const app = createApp({
  cookieSecure: config.cookieSecure,
  logger,
  db,
  webDir: config.webDir,
  demoMode: config.demoMode,
  writeRateLimitPerMinute: config.writeRateLimitPerMinute,
  trustProxy: config.trustProxy,
});

const server = app.listen(config.port, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'Server could not start');
    process.exit(1);
  }
  logger.info({ port: config.port, env: config.env }, 'Server started');
});

// Every minute: cancel money requests that are stuck in PENDING (see pending-recovery.ts).
// Every API instance runs it; SKIP LOCKED makes that safe.
const recovery = createPendingRecovery(db, { timeoutMinutes: config.pendingTimeoutMinutes });
const stopRecovery = repeatEvery(
  RECOVERY_INTERVAL_MS,
  async () => {
    const count = await recovery.run();
    if (count > 0) {
      logger.warn({ count }, 'Cancelled money requests that were stuck in PENDING');
    }
  },
  logger,
);

// Graceful shutdown. Docker sends SIGTERM on stop, Ctrl+C sends SIGINT.
// server.close() stops accepting NEW requests but lets running ones finish,
// so a transfer that is in the middle of its DB transaction is not cut off.
// The recovery job is stopped too, after its current run. Then the database pool is closed
// and the process exits.
function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  server.close(async () => {
    await stopRecovery();
    await db.destroy();
    logger.info('Shutdown complete');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
