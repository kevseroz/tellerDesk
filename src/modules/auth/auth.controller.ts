import type { RequestHandler } from 'express';
import { loginSchema } from './auth.schemas';
import type { AuthService } from './auth.service';
import { readSessionToken, SESSION_COOKIE, sessionCookieOptions } from './session-cookie';

export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookieSecure: boolean,
  ) {}

  login: RequestHandler = async (req, res) => {
    const input = loginSchema.parse(req.body);
    const { user, token, expiresAt } = await this.auth.login(input);
    // The cookie ends together with the session in the database.
    res.cookie(SESSION_COOKIE, token, {
      ...sessionCookieOptions(this.cookieSecure),
      expires: expiresAt,
    });
    res.json(user);
  };

  // Works even without a session, so the browser can always clean up.
  logout: RequestHandler = async (req, res) => {
    const token = readSessionToken(req);
    if (token) {
      await this.auth.logout(token);
    }
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(this.cookieSecure));
    res.status(204).end();
  };

  // requireLogin runs first, so req.staff is set.
  me: RequestHandler = (req, res) => {
    res.json(req.staff);
  };

  listUsers: RequestHandler = async (_req, res) => {
    res.json({ data: await this.auth.listUsers() });
  };
}
