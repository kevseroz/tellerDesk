import type { RequestHandler } from 'express';
import { staffIdOf } from '../auth/require-login';
import {
  accountIdParamsSchema,
  accountNumberParamsSchema,
  createAccountSchema,
  customerIdParamsSchema,
  searchAccountsQuerySchema,
  updateAccountStatusSchema,
} from './account.schemas';
import type { AccountService } from './account.service';

export class AccountController {
  constructor(private readonly accounts: AccountService) {}

  create: RequestHandler = async (req, res) => {
    const { customerId } = customerIdParamsSchema.parse(req.params);
    // The body is optional here (currency defaults to TRY).
    const input = createAccountSchema.parse(req.body ?? {});
    const account = await this.accounts.create(customerId, input, staffIdOf(req));
    res.status(201).location(`/api/accounts/${account.id}`).json(account);
  };

  listByCustomer: RequestHandler = async (req, res) => {
    const { customerId } = customerIdParamsSchema.parse(req.params);
    res.json({ data: await this.accounts.listByCustomer(customerId) });
  };

  search: RequestHandler = async (req, res) => {
    const query = searchAccountsQuerySchema.parse(req.query);
    res.json({ data: await this.accounts.search(query) });
  };

  getById: RequestHandler = async (req, res) => {
    const { id } = accountIdParamsSchema.parse(req.params);
    res.json(await this.accounts.getById(id));
  };

  getByNumber: RequestHandler = async (req, res) => {
    const { accountNumber } = accountNumberParamsSchema.parse(req.params);
    res.json(await this.accounts.getByNumber(accountNumber));
  };

  updateStatus: RequestHandler = async (req, res) => {
    const { id } = accountIdParamsSchema.parse(req.params);
    const { status } = updateAccountStatusSchema.parse(req.body);
    res.json(await this.accounts.updateStatus(id, status, staffIdOf(req)));
  };
}
