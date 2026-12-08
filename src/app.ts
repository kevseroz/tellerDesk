import express, { type Express } from 'express';
import type { Knex } from 'knex';
import type { Logger } from 'pino';
import { apiDocs } from './api-docs';
import { createContainer } from './container';
import { accountRoutes } from './modules/accounts/account.routes';
import { customerRoutes } from './modules/customers/customer.routes';
import { historyRoutes } from './modules/history/history.routes';
import { reportRoutes } from './modules/reports/report.routes';
import { transactionRoutes } from './modules/transactions/transaction.routes';
import { apiKeyAuth } from './shared/middlewares/api-key-auth';
import { errorHandler, notFoundHandler } from './shared/middlewares/error-handler';
import { requestLogger } from './shared/middlewares/request-logger';
import { webApp } from './web-app';

export type AppDeps = {
  apiKey: string;
  logger: Logger;
  db: Knex;
  webDir?: string; // the built UI; without it the app is the API only
};

// Builds the app but does NOT start listening on a port.
// server.ts starts it; the tests pass it to supertest without opening a port.
export function createApp({ apiKey, logger, db, webDir }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by'); // don't advertise which framework we use

  // 1. Request id + one log line per request. First, so every request is logged.
  app.use(requestLogger(logger));

  // 2. Public health check, no API key: Docker and load balancers call it.
  app.get('/health', async (req, res) => {
    try {
      await db.raw('SELECT 1');
      res.json({ status: 'ok', database: 'up' });
    } catch (error) {
      req.log.error({ err: error }, 'Health check: database is not reachable');
      res.status(503).json({ status: 'error', database: 'down' });
    }
  });

  // 3. Public API documentation: GET /docs and GET /openapi.json.
  app.use(apiDocs());

  // 4. Everything under /api needs the API key. The key is checked BEFORE the
  //    body is parsed, so we spend no work on requests from unknown clients.
  const {
    customerController,
    accountController,
    transactionController,
    historyController,
    reportController,
  } = createContainer(db);
  const api = express.Router();
  api.use(customerRoutes(customerController));
  api.use(accountRoutes(accountController));
  api.use(transactionRoutes(transactionController));
  api.use(historyRoutes(historyController));
  api.use(reportRoutes(reportController));
  app.use('/api', apiKeyAuth(apiKey), express.json(), api);

  // 5. The web UI, after the API so it can never answer an API route.
  if (webDir) {
    app.use(webApp(webDir));
  }

  // 6. Nothing matched -> 404. Must come after all routes.
  app.use(notFoundHandler);

  // 7. Turns every error into the same JSON shape. Must be last.
  app.use(errorHandler);

  return app;
}
