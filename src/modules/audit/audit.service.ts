import type { Knex } from 'knex';
import type { Page } from '../../shared/pagination';
import type { AuditEntry, AuditRepository, NewAuditEntry } from './audit.repository';
import type { AuditLogQuery } from './audit.schemas';

// The other modules write to the audit log through this service, like they read
// customers through the customer service.
export class AuditService {
  constructor(private readonly auditLog: AuditRepository) {}

  // Takes the caller's DB transaction (trx), never its own: the row is saved together
  // with the action, or not at all.
  async record(trx: Knex.Transaction, entry: NewAuditEntry): Promise<void> {
    await this.auditLog.insert(trx, entry);
  }

  async list(query: AuditLogQuery): Promise<Page<AuditEntry>> {
    return this.auditLog.list(query);
  }
}
