import { ApiError, errorMessage, fieldErrorsFrom } from '../../api/client';
import type { MoneyAction } from '../../api/transactions';
import type { Account } from '../../api/types';

// The deposit / withdraw / transfer form: what is typed, the checks done before sending
// (the API does the same checks again), and where the API's answers are shown.

export type MoneyFormValues = {
  amount: string;
  targetNumber: string; // transfer only: the receiver's account number, or a name to search
  description: string;
};

// `form` is for problems that don't belong to one field (shown above the buttons).
export type MoneyFormErrors = Partial<Record<keyof MoneyFormValues | 'form', string>>;

export const EMPTY_MONEY_FORM: MoneyFormValues = { amount: '', targetNumber: '', description: '' };

const AMOUNT = /^\d{1,15}(\.\d{1,2})?$/; // same rule as the API
const ACCOUNT_NUMBER = /^\d{10}$/;

// "1000 0000 05" -> "1000000005": account numbers are shown and copied with spaces.
export function digitsOf(text: string): string {
  return text.replace(/\s/g, '');
}

// "50,25" -> "50.25". A phone set to Turkish shows a comma on the number keypad, and many
// people write decimals with a comma. The field shows the dot right away, so what is on the
// screen is exactly what is sent (the API only takes a dot).
export function normalizeAmount(text: string): string {
  return text.replace(/,/g, '.');
}

export function validateMoneyForm(values: MoneyFormValues, action: MoneyAction): MoneyFormErrors {
  const errors: MoneyFormErrors = {};

  const amount = values.amount.trim();
  if (!amount) errors.amount = 'Enter an amount.';
  else if (!AMOUNT.test(amount)) errors.amount = 'Use a number like 100.50 (at most 2 decimals).';
  else if (/^0+(\.0+)?$/.test(amount)) errors.amount = 'The amount must be more than 0.';

  if (action === 'transfer') {
    const number = digitsOf(values.targetNumber);
    if (!number) errors.targetNumber = 'Find the account to send to.';
    else if (!ACCOUNT_NUMBER.test(number)) {
      errors.targetNumber = 'Pick an account from the list, or type its 10-digit number.';
    }
  }

  return errors;
}

export function isValidAccountNumber(text: string): boolean {
  return ACCOUNT_NUMBER.test(digitsOf(text));
}

// Why money can't go from `source` to `target`, or undefined when it can.
// Checked as soon as the receiver is found, so the problem shows before anything is sent.
export function targetProblem(source: Account, target: Account): string | undefined {
  if (target.id === source.id) return 'This is the account you send from. Choose another one.';
  if (target.currency !== source.currency) {
    return `This is a ${target.currency} account. Money can only go to a ${source.currency} account.`;
  }
  if (target.status === 'PASSIVE') return "This account is passive and can't receive money.";
  return undefined;
}

// True when we can't know whether the money moved: no answer at all, a server error, or
// the first try is still running. Only then is the same Idempotency-Key sent again, so a
// retry can never move the money twice. Any other answer is final.
export function outcomeUnknown(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 0 || error.status >= 500 || error.code === 'TRANSACTION_IN_PROGRESS')
  );
}

// Where to show an error the API sent back: under the field it's about, or above the buttons.
export function errorsFromApi(error: unknown, action: MoneyAction): MoneyFormErrors {
  if (outcomeUnknown(error)) {
    return {
      form: "We couldn't confirm that this went through. Send it again: if the first try worked, it won't happen twice.",
    };
  }
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'INSUFFICIENT_FUNDS':
        return { amount: "The balance isn't enough for this amount." };
      case 'SOURCE_ACCOUNT_PASSIVE':
        return { form: "This account is passive, so it can't send money." };
      case 'TARGET_ACCOUNT_PASSIVE':
        return action === 'transfer'
          ? { targetNumber: "This account is passive and can't receive money." }
          : { form: "This account is passive, so it can't receive money." };
      case 'CURRENCY_MISMATCH':
        return { targetNumber: 'Money can only go to an account in the same currency.' };
      case 'TIMED_OUT':
        return {
          form: "This didn't finish in time and was cancelled. No money moved: you can send it again.",
        };
    }
    // A 400 with per-field details (the API's names -> this form's names).
    const fields = fieldErrorsFrom(error);
    if (fields.amount || fields.description || fields.targetAccountId) {
      return {
        amount: fields.amount,
        description: fields.description,
        targetNumber: fields.targetAccountId,
      };
    }
  }
  return { form: errorMessage(error) };
}

export function hasErrors(errors: MoneyFormErrors): boolean {
  return Object.values(errors).some(Boolean);
}
