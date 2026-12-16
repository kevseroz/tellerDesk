import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import type { Account } from '../../api/types';
import {
  errorsFromApi,
  normalizeAmount,
  outcomeUnknown,
  targetProblem,
  validateMoneyForm,
} from './money-form';

const form = (amount: string, targetNumber = '') => ({ amount, targetNumber, description: '' });

const source: Account = {
  id: 'a',
  customerId: 'c',
  accountNumber: '1000000001',
  currency: 'TRY',
  balance: '100.00',
  status: 'ACTIVE',
  createdAt: '',
  updatedAt: '',
};

describe('validateMoneyForm', () => {
  it('needs an amount in the API’s format, more than 0', () => {
    expect(validateMoneyForm(form(''), 'deposit').amount).toBe('Enter an amount.');
    expect(validateMoneyForm(form('12,5'), 'deposit').amount).toMatch(/like 100\.50/);
    expect(validateMoneyForm(form('1.234'), 'deposit').amount).toMatch(/at most 2 decimals/);
    expect(validateMoneyForm(form('0.00'), 'deposit').amount).toBe(
      'The amount must be more than 0.',
    );
    expect(validateMoneyForm(form(' 100.5 '), 'deposit')).toEqual({});
  });

  it('needs a 10-digit account number for a transfer, spaces allowed', () => {
    expect(validateMoneyForm(form('5'), 'transfer').targetNumber).toBe(
      'Find the account to send to.',
    );
    expect(validateMoneyForm(form('5', '1000 0000'), 'transfer').targetNumber).toBe(
      'Pick an account from the list, or type its 10-digit number.',
    );
    expect(validateMoneyForm(form('5', 'elif'), 'transfer').targetNumber).toMatch(/Pick an/);
    expect(validateMoneyForm(form('5', '1000 0000 05'), 'transfer')).toEqual({});
    expect(validateMoneyForm(form('5'), 'deposit').targetNumber).toBeUndefined();
  });
});

describe('normalizeAmount', () => {
  it('turns a decimal comma into a dot and leaves the rest', () => {
    expect(normalizeAmount('50,25')).toBe('50.25');
    expect(normalizeAmount('100.5')).toBe('100.5');
    // Not guessed as a thousands separator: it becomes "1.000.50", which the check refuses.
    expect(normalizeAmount('1,000,50')).toBe('1.000.50');
  });
});

describe('targetProblem', () => {
  it('refuses the same account, another currency and a passive account', () => {
    expect(targetProblem(source, source)).toMatch(/account you send from/);
    expect(targetProblem(source, { ...source, id: 'b', currency: 'EUR' })).toBe(
      'This is a EUR account. Money can only go to a TRY account.',
    );
    expect(targetProblem(source, { ...source, id: 'b', status: 'PASSIVE' })).toMatch(/passive/);
    expect(targetProblem(source, { ...source, id: 'b' })).toBeUndefined();
  });
});

describe('outcomeUnknown (when the same Idempotency-Key must be sent again)', () => {
  it('is true only when we can’t know whether the money moved', () => {
    expect(outcomeUnknown(new ApiError(0, 'NETWORK_ERROR', ''))).toBe(true);
    expect(outcomeUnknown(new ApiError(503, 'HTTP_503', ''))).toBe(true);
    expect(outcomeUnknown(new ApiError(409, 'TRANSACTION_IN_PROGRESS', ''))).toBe(true);
    expect(outcomeUnknown(new ApiError(422, 'INSUFFICIENT_FUNDS', ''))).toBe(false);
    expect(outcomeUnknown(new ApiError(400, 'VALIDATION_ERROR', ''))).toBe(false);
  });
});

describe('errorsFromApi', () => {
  it('puts each refusal next to what it is about', () => {
    expect(errorsFromApi(new ApiError(422, 'INSUFFICIENT_FUNDS', ''), 'withdraw')).toEqual({
      amount: "The balance isn't enough for this amount.",
    });
    expect(
      errorsFromApi(new ApiError(422, 'TARGET_ACCOUNT_PASSIVE', ''), 'transfer').targetNumber,
    ).toMatch(/passive/);
    expect(errorsFromApi(new ApiError(422, 'TARGET_ACCOUNT_PASSIVE', ''), 'deposit').form).toMatch(
      /passive/,
    );
    expect(errorsFromApi(new ApiError(422, 'TIMED_OUT', ''), 'deposit').form).toMatch(
      /No money moved/,
    );
  });

  it('maps the API’s field names to the form’s', () => {
    const error = new ApiError(400, 'VALIDATION_ERROR', 'Invalid', [
      { path: 'targetAccountId', message: 'Source and target accounts must be different' },
    ]);
    expect(errorsFromApi(error, 'transfer').targetNumber).toBe(
      'Source and target accounts must be different',
    );
  });

  it('asks to send again when the result is unknown', () => {
    expect(errorsFromApi(new ApiError(503, 'HTTP_503', ''), 'deposit').form).toMatch(
      /Send it again/,
    );
  });
});
