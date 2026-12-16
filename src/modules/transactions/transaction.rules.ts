import { BusinessRuleError } from '../../shared/errors';
import { Decimal } from '../../shared/money';
import type { Account } from '../accounts/account.repository';

// Business rules for moving money, as a pure function: no database, no HTTP.
// The service calls it on the LOCKED account rows (current balance and status).
// Because it is pure, unit tests can check every rule without a database.

// The reason is saved in transactions.failure_reason, so it must stay stable.
export const FAILURE_MESSAGES = {
  SOURCE_ACCOUNT_PASSIVE: 'Source account is passive and cannot send money',
  TARGET_ACCOUNT_PASSIVE: 'Target account is passive and cannot receive money',
  CURRENCY_MISMATCH: 'Source and target accounts have different currencies',
  INSUFFICIENT_FUNDS: 'Account balance is not enough',
  // Not a rule below: set by the recovery job (pending-recovery.ts) on a transaction that
  // stayed PENDING too long. No money was moved; the request can be sent again.
  TIMED_OUT: 'The request did not finish in time and was cancelled. No money was moved',
} as const;

export type FailureReason = keyof typeof FAILURE_MESSAGES;

// A rule said no. The service records the transaction as FAILED with this reason.
export class TransactionRuleError extends BusinessRuleError {
  readonly reason: FailureReason;

  constructor(reason: FailureReason) {
    super(reason, FAILURE_MESSAGES[reason]);
    this.reason = reason;
  }
}

// deposit: only target, withdrawal: only source, transfer: both.
export type MovementToCheck = {
  source?: Account;
  target?: Account;
  amount: string;
};

// Throws a TransactionRuleError for the FIRST rule that fails, in this order.
export function checkTransactionRules({ source, target, amount }: MovementToCheck): void {
  if (source && source.status !== 'ACTIVE') {
    throw new TransactionRuleError('SOURCE_ACCOUNT_PASSIVE');
  }
  if (target && target.status !== 'ACTIVE') {
    throw new TransactionRuleError('TARGET_ACCOUNT_PASSIVE');
  }
  // No currency conversion: a TRY account can only send to a TRY account.
  if (source && target && source.currency !== target.currency) {
    throw new TransactionRuleError('CURRENCY_MISMATCH');
  }
  if (source && new Decimal(source.balance).lessThan(amount)) {
    throw new TransactionRuleError('INSUFFICIENT_FUNDS');
  }
}
