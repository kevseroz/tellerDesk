import { Router } from 'express';
import { requireRole } from '../auth/require-role';
import type { AuditController } from './audit.controller';

export function auditRoutes(controller: AuditController): Router {
  const router = Router();

  router.get('/audit-log', requireRole('ADMIN'), controller.list);

  return router;
}
