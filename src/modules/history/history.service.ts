import type { Page } from '../../shared/pagination';
import type { AccountService } from '../accounts/account.service';
import type { HistoryEntry, HistoryRepository } from './history.repository';
import type { AccountHistoryQuery } from './history.schemas';

// Read-only: the history never changes anything.
export class HistoryService {
  constructor(
    private readonly history: HistoryRepository,
    private readonly accounts: AccountService,
  ) {}

  async getAccountHistory(
    accountId: string,
    query: AccountHistoryQuery,
  ): Promise<Page<HistoryEntry>> {
    // An unknown account is a 404, not an empty list: the client sent a wrong id.
    await this.accounts.getById(accountId);
    return this.history.findByAccount(accountId, query);
  }
}
