import type { AuditAction, AuditEntry } from '../../api/types';
import { FAILURE_REASON_LABELS, formatAccountNumber, formatMoney } from '../../format';

// The names of the actions, in the "Action" filter.
export const ACTION_LABELS: Record<AuditAction, string> = {
  CUSTOMER_CREATED: 'Customer added',
  CUSTOMER_UPDATED: 'Customer edited',
  ACCOUNT_OPENED: 'Account opened',
  ACCOUNT_STATUS_CHANGED: 'Account status changed',
  DEPOSIT: 'Deposit',
  WITHDRAWAL: 'Withdrawal',
  TRANSFER: 'Transfer',
  TRANSACTION_TIMED_OUT: 'Stuck request cancelled',
};

const MONEY_WORDS = { DEPOSIT: 'deposit', WITHDRAWAL: 'withdrawal', TRANSFER: 'transfer' };

const FIELD_LABELS = { fullName: 'Name', email: 'Email', phone: 'Phone' } as const;

// One row of the Activity page, in words.
export type EntryDescription = {
  title: string; // what was done: "Made an account passive"
  subject: string; // to what: "Account 1000 0000 42"
  link: string; // where that record is in the app
  note?: string; // more about it: what changed, or why it failed
  failed?: boolean;
};

// The details are a snapshot the API saved at that moment (AuditEntry in openapi.yaml):
// a customer renamed later still shows the old name here, as it was.
export function describeEntry(entry: AuditEntry): EntryDescription {
  const { details } = entry;

  switch (entry.action) {
    case 'CUSTOMER_CREATED':
      return {
        title: 'Added a customer',
        subject: details.fullName ?? '',
        link: `/customers/${entry.entityId}`,
        note: details.email,
      };

    case 'CUSTOMER_UPDATED': {
      // "Email: old@mail.com → new@mail.com · Phone: none → +90 532 …"
      const changes = Object.entries(details.changes ?? {}).map(
        ([field, change]) =>
          `${FIELD_LABELS[field as keyof typeof FIELD_LABELS]}: ${change.from ?? 'none'} → ${change.to ?? 'none'}`,
      );
      return {
        title: 'Edited a customer',
        subject: details.fullName ?? '',
        link: `/customers/${entry.entityId}`,
        note: changes.length > 0 ? changes.join(' · ') : 'Saved without changes',
      };
    }

    case 'ACCOUNT_OPENED':
      return {
        title: 'Opened an account',
        subject: `${details.currency} account ${formatAccountNumber(details.accountNumber ?? '')}`,
        link: `/accounts/${entry.entityId}`,
        note: details.customerName && `For ${details.customerName}`,
      };

    case 'ACCOUNT_STATUS_CHANGED':
      return {
        title: details.to === 'PASSIVE' ? 'Made an account passive' : 'Made an account active',
        subject: `Account ${formatAccountNumber(details.accountNumber ?? '')}`,
        link: `/accounts/${entry.entityId}`,
        note: details.from === details.to ? 'It already was' : undefined,
      };

    // The system cancelled a request that was stuck in PENDING (the recovery job).
    case 'TRANSACTION_TIMED_OUT':
      return {
        title: `Cancelled a stuck ${details.type ? MONEY_WORDS[details.type] : 'request'}`,
        subject: moneySubject(entry),
        link: `/accounts/${details.sourceAccountId ?? details.targetAccountId}`,
        note: `Still pending after ${details.timeoutMinutes} minutes. No money moved.`,
        failed: true,
      };

    case 'DEPOSIT':
    case 'WITHDRAWAL':
    case 'TRANSFER': {
      const failed = details.status === 'FAILED';
      // A deposit only has a receiving account; the others are shown from the sender's side.
      const accountId = details.sourceAccountId ?? details.targetAccountId;
      return {
        title: ACTION_LABELS[entry.action],
        subject: moneySubject(entry),
        link: `/accounts/${accountId}`,
        note:
          failed && details.failureReason
            ? `Failed: ${FAILURE_REASON_LABELS[details.failureReason]}`
            : undefined,
        failed,
      };
    }
  }
}

// "₺250.00 · TRX-20261215-00000007"
function moneySubject({ details }: AuditEntry): string {
  return `${formatMoney(details.amount ?? '0', details.currency ?? 'TRY')} · ${details.referenceNo}`;
}
