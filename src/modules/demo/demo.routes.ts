import { Router } from 'express';
import { DEMO_STAFF } from '../../db/demo-staff';

// Public, no login: the login page asks which demo logins to show. Only the public demo
// (DEMO_MODE=true) has any; anywhere else the list is empty, so no password is ever sent.
export function demoRoutes(demoMode: boolean): Router {
  const router = Router();

  router.get('/demo-logins', (_req, res) => {
    const logins = demoMode
      ? DEMO_STAFF.map(({ role, fullName, email, password }) => ({
          role,
          fullName,
          email,
          password,
        }))
      : [];
    res.json({ logins });
  });

  return router;
}
