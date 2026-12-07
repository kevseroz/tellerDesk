import { Router } from 'express';
import type { CustomerController } from './customer.controller';

export function customerRoutes(controller: CustomerController): Router {
  const router = Router();

  router.post('/customers', controller.create);
  router.get('/customers', controller.list);
  router.get('/customers/:id', controller.getById);
  router.patch('/customers/:id', controller.update);

  return router;
}
