import { pino, type Logger } from 'pino';
import type { Config } from '../config';

export function createLogger(level: Config['logLevel']): Logger {
  return pino({
    level,
    // Secrets must never end up in log files.
    redact: ['req.headers["x-api-key"]', 'req.headers.authorization'],
  });
}
