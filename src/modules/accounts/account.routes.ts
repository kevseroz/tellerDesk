import { Router } from 'express';
import type { AccountController } from './account.controller';

export function accountRoutes(controller: AccountController): Router {
  const router = Router();

  // Accounts always belong to a customer, so they are created and listed under it.
  router.post('/customers/:customerId/accounts', controller.create);
  router.get('/customers/:customerId/accounts', controller.listByCustomer);

  router.get('/accounts/:id', controller.getById);
  router.patch('/accounts/:id/status', controller.updateStatus);

  return router;
}
