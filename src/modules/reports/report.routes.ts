import { Router } from 'express';
import type { ReportController } from './report.controller';

// Every report takes an optional date range: ?from=2026-12-01&to=2026-12-31
export function reportRoutes(controller: ReportController): Router {
  const router = Router();

  router.get('/reports/summary', controller.summary); // total money in and out
  router.get('/reports/periodic', controller.periodic); // ?period=day|week|month
  router.get('/reports/status', controller.statusStats); // success / failure statistics
  router.get('/reports/accounts/:id', controller.accountReport); // one account's movements

  return router;
}
