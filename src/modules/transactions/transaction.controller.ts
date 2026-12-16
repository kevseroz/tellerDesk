import type { Request, RequestHandler, Response } from 'express';
import { staffIdOf } from '../auth/require-login';
import {
  depositSchema,
  idempotencyHeadersSchema,
  referenceNoParamsSchema,
  transferSchema,
  withdrawSchema,
} from './transaction.schemas';
import type { TransactionResult, TransactionService } from './transaction.service';

export class TransactionController {
  constructor(private readonly transactions: TransactionService) {}

  deposit: RequestHandler = async (req, res) => {
    const idempotencyKey = readIdempotencyKey(req);
    const input = depositSchema.parse(req.body);
    sendResult(res, await this.transactions.deposit(input, idempotencyKey, staffIdOf(req)));
  };

  withdraw: RequestHandler = async (req, res) => {
    const idempotencyKey = readIdempotencyKey(req);
    const input = withdrawSchema.parse(req.body);
    sendResult(res, await this.transactions.withdraw(input, idempotencyKey, staffIdOf(req)));
  };

  transfer: RequestHandler = async (req, res) => {
    const idempotencyKey = readIdempotencyKey(req);
    const input = transferSchema.parse(req.body);
    sendResult(res, await this.transactions.transfer(input, idempotencyKey, staffIdOf(req)));
  };

  getByReferenceNo: RequestHandler = async (req, res) => {
    const { referenceNo } = referenceNoParamsSchema.parse(req.params);
    res.json(await this.transactions.getByReferenceNo(referenceNo));
  };
}

function readIdempotencyKey(req: Request): string {
  return idempotencyHeadersSchema.parse(req.headers)['idempotency-key'];
}

// A repeated request gets the same response as the first one,
// plus a header that says it was a replay.
function sendResult(res: Response, { transaction, replayed }: TransactionResult): void {
  if (replayed) {
    res.setHeader('Idempotent-Replayed', 'true');
  }
  res.status(201).location(`/api/transactions/${transaction.referenceNo}`).json(transaction);
}
