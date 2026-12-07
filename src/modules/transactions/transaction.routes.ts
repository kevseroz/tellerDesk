import { Router } from 'express';
import type { TransactionController } from './transaction.controller';

export function transactionRoutes(controller: TransactionController): Router {
  const router = Router();

  router.post('/transactions/deposit', controller.deposit);
  router.post('/transactions/withdraw', controller.withdraw);
  router.post('/transactions/transfer', controller.transfer);
  router.get('/transactions/:referenceNo', controller.getByReferenceNo);

  return router;
}
