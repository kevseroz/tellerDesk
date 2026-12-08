import express from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { requestLogger } from '../../src/shared/middlewares/request-logger';

// A tiny app with only the request logger, writing log lines into an array.
function appWithLogs(healthStatus: number) {
  const lines: { level: number; req: { url: string } }[] = [];
  const logger = pino({ level: 'info' }, { write: (line: string) => lines.push(JSON.parse(line)) });

  const app = express();
  app.use(requestLogger(logger));
  app.get('/health', (_req, res) => {
    res.status(healthStatus).json({});
  });
  app.get('/api/customers', (_req, res) => {
    res.json({});
  });

  return { app, lines };
}

const ERROR = 50; // pino's number for the "error" level

describe('requestLogger', () => {
  it('does not log a successful /health (Docker calls it every 10 seconds)', async () => {
    const { app, lines } = appWithLogs(200);

    await request(app).get('/health');

    expect(lines).toEqual([]);
  });

  it('still logs a failing /health, as an error', async () => {
    const { app, lines } = appWithLogs(503);

    await request(app).get('/health');

    expect(lines).toHaveLength(1);
    expect(lines[0].level).toBe(ERROR);
  });

  it('logs every other request', async () => {
    const { app, lines } = appWithLogs(200);

    await request(app).get('/api/customers');

    expect(lines.map((line) => line.req.url)).toEqual(['/api/customers']);
  });
});
