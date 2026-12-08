import type { RequestHandler } from 'express';
import { toPaginatedResponse } from '../../shared/pagination';
import { accountIdParamsSchema } from '../accounts/account.schemas';
import { accountHistoryQuerySchema } from './history.schemas';
import type { HistoryService } from './history.service';

export class HistoryController {
  constructor(private readonly history: HistoryService) {}

  getAccountHistory: RequestHandler = async (req, res) => {
    const { id } = accountIdParamsSchema.parse(req.params);
    const query = accountHistoryQuerySchema.parse(req.query);
    const page = await this.history.getAccountHistory(id, query);
    res.json(toPaginatedResponse(page, query));
  };
}
