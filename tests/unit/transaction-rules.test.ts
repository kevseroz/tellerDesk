import { describe, expect, it } from 'vitest';
import type { Account } from '../../src/modules/accounts/account.repository';
import {
  checkTransactionRules,
  TransactionRuleError,
} from '../../src/modules/transactions/transaction.rules';

// checkTransactionRules is a pure function: plain objects in, an error or nothing out.
// No database, no HTTP, so these tests run in milliseconds.

function account(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-1',
    customerId: 'cus-1',
    accountNumber: '1000000001',
    currency: 'TRY',
    balance: '100.00',
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

// Runs the rules and returns the reason code they failed with (or undefined if they passed).
function failureOf(input: Parameters<typeof checkTransactionRules>[0]): string | undefined {
  try {
    checkTransactionRules(input);
    return undefined;
  } catch (error) {
    if (error instanceof TransactionRuleError) {
      return error.reason;
    }
    throw error;
  }
}

describe('checkTransactionRules', () => {
  describe('balance', () => {
    it('allows taking out less than the balance', () => {
      expect(
        failureOf({ source: account({ balance: '100.00' }), amount: '99.99' }),
      ).toBeUndefined();
    });

    it('allows taking out exactly the whole balance', () => {
      expect(
        failureOf({ source: account({ balance: '100.00' }), amount: '100.00' }),
      ).toBeUndefined();
    });

    it('rejects taking out one cent more than the balance', () => {
      expect(failureOf({ source: account({ balance: '100.00' }), amount: '100.01' })).toBe(
        'INSUFFICIENT_FUNDS',
      );
    });

    it('rejects any withdrawal from an empty account', () => {
      expect(failureOf({ source: account({ balance: '0.00' }), amount: '0.01' })).toBe(
        'INSUFFICIENT_FUNDS',
      );
    });

    it('compares exact decimals, not floats (0.1 + 0.2 is exactly 0.3)', () => {
      // With JS numbers, 0.1 + 0.2 = 0.30000000000000004 and this would wrongly fail.
      expect(failureOf({ source: account({ balance: '0.30' }), amount: '0.30' })).toBeUndefined();
    });

    it('handles very large amounts without rounding', () => {
      const balance = '999999999999999.99'; // too big for an exact JS number
      expect(failureOf({ source: account({ balance }), amount: balance })).toBeUndefined();
      expect(
        failureOf({ source: account({ balance: '999999999999999.98' }), amount: balance }),
      ).toBe('INSUFFICIENT_FUNDS');
    });

    it('does not check the balance for a deposit (only a target)', () => {
      expect(failureOf({ target: account({ balance: '0.00' }), amount: '500.00' })).toBeUndefined();
    });
  });

  describe('account status', () => {
    it('rejects a withdrawal from a passive account', () => {
      expect(failureOf({ source: account({ status: 'PASSIVE' }), amount: '10' })).toBe(
        'SOURCE_ACCOUNT_PASSIVE',
      );
    });

    it('rejects a deposit to a passive account', () => {
      expect(failureOf({ target: account({ status: 'PASSIVE' }), amount: '10' })).toBe(
        'TARGET_ACCOUNT_PASSIVE',
      );
    });

    it('rejects a transfer to a passive account', () => {
      expect(
        failureOf({
          source: account({ id: 'a' }),
          target: account({ id: 'b', status: 'PASSIVE' }),
          amount: '10',
        }),
      ).toBe('TARGET_ACCOUNT_PASSIVE');
    });
  });

  describe('currency', () => {
    it('allows a transfer between two accounts with the same currency', () => {
      expect(
        failureOf({
          source: account({ id: 'a', currency: 'USD' }),
          target: account({ id: 'b', currency: 'USD' }),
          amount: '10',
        }),
      ).toBeUndefined();
    });

    it('rejects a transfer between different currencies', () => {
      expect(
        failureOf({
          source: account({ id: 'a', currency: 'TRY' }),
          target: account({ id: 'b', currency: 'EUR' }),
          amount: '10',
        }),
      ).toBe('CURRENCY_MISMATCH');
    });
  });

  // When several rules fail, the client gets ONE clear reason. The order is fixed,
  // so the same request always gets the same answer.
  describe('order of the rules', () => {
    it('reports a passive source before anything else', () => {
      expect(
        failureOf({
          source: account({ id: 'a', status: 'PASSIVE', currency: 'TRY', balance: '0.00' }),
          target: account({ id: 'b', status: 'PASSIVE', currency: 'USD' }),
          amount: '10',
        }),
      ).toBe('SOURCE_ACCOUNT_PASSIVE');
    });

    it('reports a currency mismatch before insufficient funds', () => {
      expect(
        failureOf({
          source: account({ id: 'a', currency: 'TRY', balance: '0.00' }),
          target: account({ id: 'b', currency: 'USD' }),
          amount: '10',
        }),
      ).toBe('CURRENCY_MISMATCH');
    });
  });

  it('throws a 422 error with the reason code and a readable message', () => {
    const run = () => checkTransactionRules({ source: account({ balance: '5.00' }), amount: '10' });

    expect(run).toThrow(TransactionRuleError);
    expect(run).toThrow(
      expect.objectContaining({
        statusCode: 422,
        code: 'INSUFFICIENT_FUNDS',
        message: 'Account balance is not enough',
      }),
    );
  });
});
