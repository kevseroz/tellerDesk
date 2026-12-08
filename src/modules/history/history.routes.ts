import { Router } from 'express';
import type { HistoryController } from './history.controller';

export function historyRoutes(controller: HistoryController): Router {
  const router = Router();

  // e.g. /accounts/:id/transactions?from=2026-12-01&to=2026-12-31&type=TRANSFER&page=2
  router.get('/accounts/:id/transactions', controller.getAccountHistory);

  return router;
}
