import type { Knex } from 'knex';
import { whereInDateRange } from '../../shared/date-range';
import type { Page } from '../../shared/pagination';
import type { StaffRole } from '../auth/auth.repository';
import type { AuditAction, AuditLogQuery } from './audit.schemas';

export type AuditEntityType = 'CUSTOMER' | 'ACCOUNT' | 'TRANSACTION';

// What a service records about one action. actorId is null only for the system's own
// action, TRANSACTION_TIMED_OUT (a CHECK constraint enforces that).
export type NewAuditEntry = {
  actorId: string | null;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  details: Record<string, unknown>;
};

// One row of the Activity page.
export type AuditEntry = {
  id: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: Date;
  actor: { id: string; fullName: string; email: string; role: StaffRole } | null; // null = the system
};

type AuditEntryRow = {
  id: string; // BIGSERIAL: pg returns a bigint as a string
  action: AuditAction;
  entity_type: AuditEntityType;
  entity_id: string;
  details: Record<string, unknown>; // JSONB comes back already parsed
  created_at: Date;
  // null for the system's rows. The LEFT JOIN then finds no user and the three columns
  // below are null too; they're only read when actor_id is set (the foreign key then
  // guarantees the user exists).
  actor_id: string | null;
  actor_full_name: string;
  actor_email: string;
  actor_role: StaffRole;
};

function toAuditEntry(row: AuditEntryRow): AuditEntry {
  return {
    id: row.id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    details: row.details,
    createdAt: row.created_at,
    actor:
      row.actor_id === null
        ? null
        : {
            id: row.actor_id,
            fullName: row.actor_full_name,
            email: row.actor_email,
            role: row.actor_role,
          },
  };
}

// The audit log is append-only: an insert and reads, no update or delete
// (the database triggers would reject them anyway).
export class AuditRepository {
  constructor(private readonly db: Knex) {}

  // Always inside the DB transaction (trx) of the action it records.
  async insert(trx: Knex.Transaction, entry: NewAuditEntry): Promise<void> {
    await trx('audit_log').insert({
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      details: entry.details,
    });
  }

  // Newest first. Uses audit_log_created_at_idx, or audit_log_actor_idx with an actor.
  async list(query: AuditLogQuery): Promise<Page<AuditEntry>> {
    const filtered = this.db('audit_log as a').modify((qb) => {
      whereInDateRange(qb, 'a.created_at', query);
      if (query.actorId) qb.where('a.actor_id', query.actorId);
      if (query.action) qb.where('a.action', query.action);
    });

    const [rows, counted] = await Promise.all([
      filtered
        .clone()
        .leftJoin('staff_users as u', 'u.id', 'a.actor_id') // the system's rows have no user
        .select<AuditEntryRow[]>(
          'a.id',
          'a.action',
          'a.entity_type',
          'a.entity_id',
          'a.details',
          'a.created_at',
          'a.actor_id',
          'u.full_name as actor_full_name',
          'u.email as actor_email',
          'u.role as actor_role',
        )
        .orderBy([
          { column: 'a.created_at', order: 'desc' },
          { column: 'a.id', order: 'desc' }, // tie-breaker: same order on every page
        ])
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      filtered.clone().count({ total: '*' }).first(),
    ]);

    return { items: rows.map(toAuditEntry), total: Number(counted?.total ?? 0) };
  }
}
