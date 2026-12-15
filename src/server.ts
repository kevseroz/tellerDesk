import { createApp } from './app';
import { config } from './config';
import { createDb } from './db/knex';
import { createLogger } from './shared/logger';

const logger = createLogger(config.logLevel);
const db = createDb(config.databaseUrl);
const app = createApp({ cookieSecure: config.cookieSecure, logger, db, webDir: config.webDir });

const server = app.listen(config.port, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'Server could not start');
    process.exit(1);
  }
  logger.info({ port: config.port, env: config.env }, 'Server started');
});

// Graceful shutdown. Docker sends SIGTERM on stop, Ctrl+C sends SIGINT.
// server.close() stops accepting NEW requests but lets running ones finish,
// so a transfer that is in the middle of its DB transaction is not cut off.
// Then the database pool is closed and the process exits.
function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  server.close(async () => {
    await db.destroy();
    logger.info('Shutdown complete');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
