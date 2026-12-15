import express, { Router, type RequestHandler } from 'express';
import type { AuthController } from './auth.controller';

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

  return router;
}
