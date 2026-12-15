import type { Knex } from 'knex';

export type StaffRole = 'TELLER' | 'ADMIN';

// A logged-in user, as the rest of the app sees them. No password hash.
export type StaffUser = {
  id: string;
  email: string;
  fullName: string;
  role: StaffRole;
};

// Only the login needs these two.
export type StaffUserWithPassword = StaffUser & { passwordHash: string; isActive: boolean };

type StaffUserRow = {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role: StaffRole;
  is_active: boolean;
};

function toStaffUser(row: StaffUserRow): StaffUser {
  return { id: row.id, email: row.email, fullName: row.full_name, role: row.role };
}

export class AuthRepository {
  constructor(private readonly db: Knex) {}

  async findUserByEmail(email: string): Promise<StaffUserWithPassword | undefined> {
    // lower(email) = lower(?) uses the unique index on lower(email).
    const row = await this.db<StaffUserRow>('staff_users')
      .whereRaw('lower(email) = lower(?)', [email])
      .first();

    return row && { ...toStaffUser(row), passwordHash: row.password_hash, isActive: row.is_active };
  }

  // The expiry is computed by the database, like the check in findUserBySession, so the
  // app's clock and the database's clock can never disagree about it.
  async createSession(tokenHash: string, userId: string, hours: number): Promise<Date> {
    const [row] = await this.db('staff_sessions')
      .insert({
        token_hash: tokenHash,
        user_id: userId,
        expires_at: this.db.raw('now() + make_interval(hours => ?)', [hours]),
      })
      .returning('expires_at');

    return row.expires_at;
  }

  // The user behind a session, or undefined when the session doesn't exist, has expired,
  // or belongs to a deactivated user. One query on every API request, by primary key.
  async findUserBySession(tokenHash: string): Promise<StaffUser | undefined> {
    const row = await this.db<StaffUserRow>('staff_sessions as s')
      .join('staff_users as u', 'u.id', 's.user_id')
      .where('s.token_hash', tokenHash)
      .andWhere('s.expires_at', '>', this.db.fn.now())
      .andWhere('u.is_active', true)
      .first('u.*');

    return row && toStaffUser(row);
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db('staff_sessions').where({ token_hash: tokenHash }).delete();
  }

  // Housekeeping at login, so old sessions don't pile up.
  async deleteExpiredSessions(userId: string): Promise<void> {
    await this.db('staff_sessions')
      .where({ user_id: userId })
      .andWhere('expires_at', '<=', this.db.fn.now())
      .delete();
  }
}
