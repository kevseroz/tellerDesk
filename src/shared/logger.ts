import { pino, type Logger } from 'pino';
import type { Config } from '../config';

export function createLogger(level: Config['logLevel']): Logger {
  return pino({
    level,
    // Secrets must never end up in log files: the session cookie is a password for a while.
    redact: ['req.headers.cookie', 'res.headers["set-cookie"]', 'req.headers.authorization'],
  });
}
