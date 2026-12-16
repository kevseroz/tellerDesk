import type { RequestHandler } from 'express';
import { toPaginatedResponse } from '../../shared/pagination';
import { auditLogQuerySchema } from './audit.schemas';
import type { AuditService } from './audit.service';

export class AuditController {
  constructor(private readonly auditLog: AuditService) {}

  list: RequestHandler = async (req, res) => {
    const query = auditLogQuerySchema.parse(req.query);
    const page = await this.auditLog.list(query);
    res.json(toPaginatedResponse(page, query));
  };
}
