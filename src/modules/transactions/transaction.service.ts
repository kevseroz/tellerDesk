import type { Knex } from 'knex';
import { isUniqueViolation } from '../../db/errors';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../shared/errors';
import { Decimal } from '../../shared/money';
import type { Account, AccountRepository } from '../accounts/account.repository';
import type { Currency } from '../accounts/account.schemas';
import type { AccountService } from '../accounts/account.service';
import type { NewAuditEntry } from '../audit/audit.repository';
import type { AuditService } from '../audit/audit.service';
import type { LedgerEntry, LedgerRepository } from './ledger.repository';
import type {
  NewTransaction,
  Transaction,
  TransactionRepository,
  TransactionType,
} from './transaction.repository';
import {
  checkTransactionRules,
  FAILURE_MESSAGES,
  TransactionRuleError,
  type FailureReason,
} from './transaction.rules';
import type { DepositInput, TransferInput, WithdrawInput } from './transaction.schemas';

// What one money request asks for. Deposit, withdraw and transfer all have this shape:
// a deposit has only a target, a withdrawal only a source, a transfer both.
type MoneyMovement = {
  type: TransactionType;
  amount: string;
  sourceAccountId: string | null;
  targetAccountId: string | null;
  description?: string;
};

export type TransactionResult = {
  transaction: Transaction;
  replayed: boolean; // true = this Idempotency-Key was seen before, nothing new happened
};

export type TransactionDetail = Transaction & { entries: LedgerEntry[] };

export class TransactionService {
  constructor(
    private readonly db: Knex, // the service decides where a DB transaction starts and ends
    private readonly transactions: TransactionRepository,
    private readonly ledger: LedgerRepository,
    private readonly accountRepository: AccountRepository,
    private readonly accountService: AccountService,
    private readonly audit: AuditService,
  ) {}

  // actorId (below) = the logged-in staff user, for the audit log.

  deposit(
    input: DepositInput,
    idempotencyKey: string,
    actorId: string,
  ): Promise<TransactionResult> {
    return this.execute(
      {
        type: 'DEPOSIT',
        amount: input.amount,
        sourceAccountId: null,
        targetAccountId: input.accountId,
        description: input.description,
      },
      idempotencyKey,
      actorId,
    );
  }

  withdraw(
    input: WithdrawInput,
    idempotencyKey: string,
    actorId: string,
  ): Promise<TransactionResult> {
    return this.execute(
      {
        type: 'WITHDRAWAL',
        amount: input.amount,
        sourceAccountId: input.accountId,
        targetAccountId: null,
        description: input.description,
      },
      idempotencyKey,
      actorId,
    );
  }

  transfer(
    input: TransferInput,
    idempotencyKey: string,
    actorId: string,
  ): Promise<TransactionResult> {
    return this.execute(
      {
        type: 'TRANSFER',
        amount: input.amount,
        sourceAccountId: input.sourceAccountId,
        targetAccountId: input.targetAccountId,
        description: input.description,
      },
      idempotencyKey,
      actorId,
    );
  }

  // The transaction plus its ledger entries: what happened to each account.
  // SUCCESS has 1 entry (deposit, withdrawal) or 2 (transfer); PENDING and FAILED have none.
  async getByReferenceNo(referenceNo: string): Promise<TransactionDetail> {
    const transaction = await this.transactions.findByReferenceNo(referenceNo);
    if (!transaction) {
      throw new NotFoundError('Transaction', referenceNo);
    }
    const entries = await this.ledger.findByTransactionId(transaction.id);
    return { ...transaction, entries };
  }

  // The same steps for every kind of money movement.
  private async execute(
    movement: MoneyMovement,
    idempotencyKey: string,
    actorId: string,
  ): Promise<TransactionResult> {
    // 1. The accounts must exist (404 otherwise, and no transaction is recorded).
    const currency = await this.findCurrency(movement);

    // 2. Save the transaction as PENDING, in its own short commit. This gives it a
    //    reference number and claims the idempotency key. A repeated request stops here,
    //    so a replay writes no second audit row: nothing new happened.
    const started = await this.createPendingOrReplay({ ...movement, currency, idempotencyKey });
    if (started.replayed) {
      return started;
    }
    const pending = started.transaction;

    // 3. Move the money in ONE DB transaction: all of it happens, or none of it.
    try {
      const completed = await this.db.transaction((trx) =>
        this.moveMoney(trx, pending, movement, actorId),
      );
      return { transaction: completed, replayed: false };
    } catch (error) {
      // 4. A business rule said no. Everything in step 3 was rolled back.
      //    The attempt is recorded as FAILED, so it appears in history and reports,
      //    and in the audit log: who tried it. Both in one DB transaction.
      if (error instanceof TransactionRuleError) {
        const reason = error.reason;
        await this.db.transaction(async (trx) => {
          const failed = await this.transactions.markFailed(trx, pending.id, reason);
          await this.audit.record(trx, auditEntryFor(failed, actorId));
        });
        throw failedTransactionError(reason, pending.referenceNo);
      }
      // Anything else (e.g. the database went down): nothing was moved and the
      // row stays PENDING. The recovery job (pending-recovery.ts) cancels it later.
      throw error;
    }
  }

  // Runs inside the DB transaction (trx). Every query here must use trx.
  private async moveMoney(
    trx: Knex.Transaction,
    transaction: Transaction,
    movement: MoneyMovement,
    actorId: string,
  ): Promise<Transaction> {
    // a. Lock the account rows. Other requests for the same accounts wait here.
    const locked = await this.lockAccounts(trx, accountIdsOf(movement));
    const source = movement.sourceAccountId ? locked.get(movement.sourceAccountId) : undefined;
    const target = movement.targetAccountId ? locked.get(movement.targetAccountId) : undefined;

    // b. Check the rules on the LOCKED rows: this balance cannot change until we commit.
    checkTransactionRules({ source, target, amount: movement.amount });

    // c. Change the balances and write the ledger (double entry).
    if (source) {
      await this.writeEntry(trx, transaction.id, source, 'DEBIT', movement.amount);
    }
    if (target) {
      await this.writeEntry(trx, transaction.id, target, 'CREDIT', movement.amount);
    }

    // d. SUCCESS and the audit row are committed together with c, or not at all.
    const completed = await this.transactions.markSuccess(trx, transaction.id);
    if (!completed) {
      // The recovery job cancelled this transaction while it waited for its locks: it was
      // PENDING for too long. Throwing rolls back c, so no money moves, and the answer is
      // the same 422 a retry with this key would get.
      throw failedTransactionError('TIMED_OUT', transaction.referenceNo);
    }
    await this.audit.record(trx, auditEntryFor(completed, actorId));
    return completed;
  }

  // Deadlock prevention: a transfer A->B locks A, then B. At the same moment a transfer
  // B->A locks B, then A. Each waits for the other forever (a deadlock).
  // If every request locks in the SAME order (sorted ids), that cycle cannot happen.
  private async lockAccounts(trx: Knex.Transaction, ids: string[]): Promise<Map<string, Account>> {
    const locked = new Map<string, Account>();
    for (const id of [...ids].sort()) {
      const account = await this.accountRepository.lockForUpdate(trx, id);
      if (!account) {
        throw new NotFoundError('Account', id);
      }
      locked.set(id, account);
    }
    return locked;
  }

  private async writeEntry(
    trx: Knex.Transaction,
    transactionId: string,
    account: Account,
    direction: 'DEBIT' | 'CREDIT',
    amount: string,
  ): Promise<void> {
    const balance = new Decimal(account.balance);
    const balanceAfter = (
      direction === 'DEBIT' ? balance.minus(amount) : balance.plus(amount)
    ).toFixed(2);

    await this.accountRepository.updateBalance(trx, account.id, balanceAfter);
    await this.ledger.insert(trx, {
      transactionId,
      accountId: account.id,
      direction,
      amount,
      balanceAfter,
    });
  }

  // Read WITHOUT a lock: only to check the accounts exist and to get the currency,
  // which never changes. Balance and status are read later, from the locked rows.
  private async findCurrency(movement: MoneyMovement): Promise<Currency> {
    const accounts = await Promise.all(
      accountIdsOf(movement).map((id) => this.accountService.getById(id)),
    );
    return accounts[0].currency; // the source's currency, or the target's for a deposit
  }

  private async createPendingOrReplay(request: NewTransaction): Promise<TransactionResult> {
    try {
      const transaction = await this.transactions.createPending(request);
      return { transaction, replayed: false };
    } catch (error) {
      // The UNIQUE constraint on idempotency_key says: this key was used before.
      if (isUniqueViolation(error, 'transactions_idempotency_key_unique')) {
        return this.replay(request);
      }
      throw error;
    }
  }

  // Same key again. Answer the way the first request was answered, without moving money.
  private async replay(request: NewTransaction): Promise<TransactionResult> {
    const existing = await this.transactions.findByIdempotencyKey(request.idempotencyKey);

    if (!existing || !isSameRequest(existing, request)) {
      throw new BusinessRuleError(
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different request',
      );
    }
    if (existing.status === 'PENDING') {
      throw new ConflictError(
        'TRANSACTION_IN_PROGRESS',
        'A request with this Idempotency-Key is still being processed, try again later',
        { referenceNo: existing.referenceNo },
      );
    }
    if (existing.status === 'FAILED') {
      // failure_reason is only ever written by markFailed, with a FailureReason.
      const reason = existing.failureReason as FailureReason;
      throw failedTransactionError(reason, existing.referenceNo);
    }
    return { transaction: existing, replayed: true };
  }
}

function accountIdsOf(movement: MoneyMovement): string[] {
  return [movement.sourceAccountId, movement.targetAccountId].filter(
    (id): id is string => id !== null,
  );
}

// The same key must come with the same request. Otherwise the client has a bug.
function isSameRequest(existing: Transaction, request: NewTransaction): boolean {
  return (
    existing.type === request.type &&
    new Decimal(existing.amount).equals(request.amount) &&
    existing.sourceAccountId === request.sourceAccountId &&
    existing.targetAccountId === request.targetAccountId
  );
}

// The audit row of a finished money request: one per request, SUCCESS or FAILED.
function auditEntryFor(transaction: Transaction, actorId: string): NewAuditEntry {
  return {
    actorId,
    action: transaction.type,
    entityType: 'TRANSACTION',
    entityId: transaction.id,
    details: moneyAuditDetails(transaction),
  };
}

// What the audit log keeps about a money request. Also used by the recovery job.
export function moneyAuditDetails(transaction: Transaction) {
  return {
    referenceNo: transaction.referenceNo,
    status: transaction.status,
    failureReason: transaction.failureReason,
    amount: transaction.amount,
    currency: transaction.currency,
    sourceAccountId: transaction.sourceAccountId,
    targetAccountId: transaction.targetAccountId,
  };
}

// 422 with the reason and the reference number of the FAILED transaction.
function failedTransactionError(reason: FailureReason, referenceNo: string): BusinessRuleError {
  return new BusinessRuleError(reason, FAILURE_MESSAGES[reason], { referenceNo });
}
