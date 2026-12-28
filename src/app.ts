import express, { type Express } from 'express';
import type { Knex } from 'knex';
import type { Logger } from 'pino';
import { apiDocs } from './api-docs';
import { createContainer } from './container';
import { accountRoutes } from './modules/accounts/account.routes';
import { auditRoutes } from './modules/audit/audit.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { loginRateLimit } from './modules/auth/login-rate-limit';
import { customerRoutes } from './modules/customers/customer.routes';
import { demoRoutes } from './modules/demo/demo.routes';
import { historyRoutes } from './modules/history/history.routes';
import { reportRoutes } from './modules/reports/report.routes';
import { transactionRoutes } from './modules/transactions/transaction.routes';
import { errorHandler, notFoundHandler } from './shared/middlewares/error-handler';
import { requestLogger } from './shared/middlewares/request-logger';
import { sameOriginOnly } from './shared/middlewares/same-origin-only';
import { writeRateLimit } from './shared/middlewares/write-rate-limit';
import { webApp } from './web-app';

export type AppDeps = {
  cookieSecure: boolean; // send the session cookie over HTTPS only
  logger: Logger;
  db: Knex;
  webDir?: string; // the built UI; without it the app is the API only
  demoMode?: boolean; // the public demo: the login page shows the demo logins
  writeRateLimitPerMinute?: number; // changes per IP address per minute; 0 or unset = no limit
  trustProxy?: number; // proxies in front of the API (see TRUST_PROXY in load-config.ts)
};

// Builds the app but does NOT start listening on a port.
// server.ts starts it; the tests pass it to supertest without opening a port.
export function createApp({
  cookieSecure,
  logger,
  db,
  webDir,
  demoMode = false,
  writeRateLimitPerMinute = 0,
  trustProxy = 0,
}: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by'); // don't advertise which framework we use
  // Behind the host's proxy, req.ip is the visitor's address (from X-Forwarded-For) and
  // not the proxy's. Only as many hops as configured: the header is easy to fake.
  app.set('trust proxy', trustProxy);

  // 1. Request id + one log line per request. First, so every request is logged.
  app.use(requestLogger(logger));

  // 2. Public health check, no login: Docker and load balancers call it.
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

  // 4. The API.
  const {
    requireLogin,
    authController,
    customerController,
    accountController,
    transactionController,
    historyController,
    reportController,
    auditController,
  } = createContainer(db, { cookieSecure });
  const api = express.Router();
  api.use(customerRoutes(customerController));
  api.use(accountRoutes(accountController));
  api.use(transactionRoutes(transactionController));
  api.use(historyRoutes(historyController));
  api.use(reportRoutes(reportController));
  api.use(auditRoutes(auditController));

  //    a. Requests that change data must come from our own pages (CSRF protection).
  app.use('/api', sameOriginOnly);
  //    b. Log in, log out (public) and "who am I" (needs a session).
  //       A new rate limiter per app, so each test app starts with clean counts.
  app.use('/api', authRoutes(authController, requireLogin, loginRateLimit()));
  //    c. The demo logins for the login page (public; an empty list outside the demo).
  app.use('/api', demoRoutes(demoMode));
  //    d. Everything else needs a logged-in user. The session is checked BEFORE the body
  //       is parsed, so we spend no work on requests from strangers. Then the limit on
  //       changes per IP address, if there is one.
  const limits = writeRateLimitPerMinute > 0 ? [writeRateLimit(writeRateLimitPerMinute)] : [];
  app.use('/api', requireLogin, ...limits, express.json(), api);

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
