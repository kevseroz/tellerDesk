import express, { Router, type RequestHandler } from 'express';
import type { AuthController } from './auth.controller';
import { requireRole } from './require-role';

export function authRoutes(
  controller: AuthController,
  requireLogin: RequestHandler,
  loginRateLimit: RequestHandler,
): Router {
  const router = Router();

  // The rate limit comes before the body is parsed: a blocked client costs almost nothing.
  router.post('/auth/login', loginRateLimit, express.json(), controller.login);
  router.post('/auth/logout', controller.logout);
  router.get('/auth/me', requireLogin, controller.me);

  // All staff users, for the Activity page's filter: admins only.
  router.get('/staff-users', requireLogin, requireRole('ADMIN'), controller.listUsers);

  return router;
}
