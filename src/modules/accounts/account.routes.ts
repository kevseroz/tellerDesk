import { Router } from 'express';
import { requireRole } from '../auth/require-role';
import type { AccountController } from './account.controller';

export function accountRoutes(controller: AccountController): Router {
  const router = Router();

  // Accounts always belong to a customer, so they are created and listed under it.
  router.post('/customers/:customerId/accounts', controller.create);
  router.get('/customers/:customerId/accounts', controller.listByCustomer);

  // Find an account by the number people type (e.g. the target of a transfer),
  // or search by the owner's name or part of the number (?search=elif&currency=EUR).
  router.get('/accounts', controller.search);
  router.get('/accounts/by-number/:accountNumber', controller.getByNumber);
  router.get('/accounts/:id', controller.getById);
  // Making an account passive or active again: admins only.
  router.patch('/accounts/:id/status', requireRole('ADMIN'), controller.updateStatus);

  return router;
}
