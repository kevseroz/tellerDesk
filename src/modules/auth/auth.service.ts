import { randomUUID } from 'node:crypto';
import { UnauthorizedError } from '../../shared/errors';
import type { AuthRepository, StaffMember, StaffUser } from './auth.repository';
import type { LoginInput } from './auth.schemas';
import { hashPassword, verifyPassword } from './password';
import { hashSessionToken, newSessionToken } from './session-token';

// A session lasts one working day. After that the user logs in again.
export const SESSION_HOURS = 8;

export type LoginResult = {
  user: StaffUser;
  token: string; // goes into the cookie; the database keeps only its hash
  expiresAt: Date;
};

export class AuthService {
  // A real hash of a random password, made once. When the email is unknown, the password
  // is still checked against it, so a wrong email takes as long as a wrong password and
  // the response time doesn't reveal which emails belong to staff.
  private readonly unknownUserHash = hashPassword(randomUUID());

  constructor(private readonly auth: AuthRepository) {}

  async login({ email, password }: LoginInput): Promise<LoginResult> {
    const user = await this.auth.findUserByEmail(email);
    const passwordHash = user?.passwordHash ?? (await this.unknownUserHash);
    const passwordIsRight = await verifyPassword(passwordHash, password);

    // Same answer for "no such email" and "wrong password".
    if (!user || !passwordIsRight) {
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Email or password is wrong');
    }
    // Only said after the right password, so it reveals nothing to someone guessing.
    if (!user.isActive) {
      throw new UnauthorizedError(
        'USER_INACTIVE',
        'This user is deactivated. Ask an admin to turn it back on.',
      );
    }

    // Always a new token: a token someone planted in the browser before the login
    // (session fixation) is never the one that becomes logged in.
    const token = newSessionToken();
    await this.auth.deleteExpiredSessions(user.id);
    const expiresAt = await this.auth.createSession(
      hashSessionToken(token),
      user.id,
      SESSION_HOURS,
    );

    return {
      // Only the public fields, never the password hash.
      user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
      token,
      expiresAt,
    };
  }

  // Deleting the row ends the session at once, on the server. The cookie alone is worthless.
  async logout(token: string): Promise<void> {
    await this.auth.deleteSession(hashSessionToken(token));
  }

  async findUserBySession(token: string): Promise<StaffUser | undefined> {
    return this.auth.findUserBySession(hashSessionToken(token));
  }

  async listUsers(): Promise<StaffMember[]> {
    return this.auth.listUsers();
  }
}
