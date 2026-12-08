import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  depositSchema,
  idempotencyHeadersSchema,
  transferSchema,
} from '../../src/modules/transactions/transaction.schemas';

// Input validation: these requests never reach the service, the API answers 400.

describe('amount', () => {
  const accountId = randomUUID();

  it.each(['100', '100.5', '100.50', '0.01', '999999999999999.99'])('accepts %j', (amount) => {
    expect(depositSchema.safeParse({ accountId, amount }).success).toBe(true);
  });

  it.each([
    ['0', 'zero'],
    ['0.00', 'zero with decimals'],
    ['-5', 'negative'],
    ['10.123', 'more than 2 decimals'],
    ['1e3', 'scientific notation'],
    ['1,50', 'comma instead of a point'],
    [' 10', 'spaces'],
    ['abc', 'not a number'],
    ['', 'empty'],
    ['1234567890123456', 'more than 15 digits'],
  ])('rejects %j (%s)', (amount) => {
    expect(depositSchema.safeParse({ accountId, amount }).success).toBe(false);
  });

  it('rejects a JSON number, because a float may already have lost precision', () => {
    expect(depositSchema.safeParse({ accountId, amount: 10 }).success).toBe(false);
  });

  it('gives one clear message for a badly formed amount', () => {
    const result = depositSchema.safeParse({ accountId, amount: 'abc' });

    // abort: true stops after the format check, so "> 0" never runs on "abc".
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'Amount must be a string like "100.50" (max 2 decimals)',
    ]);
  });
});

describe('transfer', () => {
  it('rejects a transfer to the same account', () => {
    const id = randomUUID();

    const result = transferSchema.safeParse({
      sourceAccountId: id,
      targetAccountId: id,
      amount: '10',
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['targetAccountId'],
      message: 'Source and target accounts must be different',
    });
  });

  it('accepts two different accounts', () => {
    const result = transferSchema.safeParse({
      sourceAccountId: randomUUID(),
      targetAccountId: randomUUID(),
      amount: '10',
    });

    expect(result.success).toBe(true);
  });
});

describe('Idempotency-Key header', () => {
  it('is required', () => {
    expect(idempotencyHeadersSchema.safeParse({}).success).toBe(false);
  });

  it('cannot be blank', () => {
    expect(idempotencyHeadersSchema.safeParse({ 'idempotency-key': '   ' }).success).toBe(false);
  });

  it('accepts a UUID', () => {
    expect(idempotencyHeadersSchema.safeParse({ 'idempotency-key': randomUUID() }).success).toBe(
      true,
    );
  });
});
