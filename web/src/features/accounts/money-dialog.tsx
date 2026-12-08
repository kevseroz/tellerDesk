import { useState, type FormEvent } from 'react';
import { useAccountByNumber, useCustomerAccounts } from '../../api/accounts';
import { ApiError, errorMessage } from '../../api/client';
import { useCustomer } from '../../api/customers';
import { useMoveMoney, type MoneyAction } from '../../api/transactions';
import type { Account } from '../../api/types';
import { AlertIcon, CheckIcon } from '../../components/icons';
import { showToast } from '../../components/toaster';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { TextField } from '../../components/ui/text-field';
import { CURRENCY_NAMES, CURRENCY_SYMBOLS, formatAccountNumber, formatMoney } from '../../format';
import {
  digitsOf,
  EMPTY_MONEY_FORM,
  errorsFromApi,
  hasErrors,
  isValidAccountNumber,
  outcomeUnknown,
  targetProblem,
  validateMoneyForm,
  type MoneyFormErrors,
  type MoneyFormValues,
} from './money-form';

const TITLES: Record<MoneyAction, string> = {
  deposit: 'Deposit money',
  withdraw: 'Withdraw money',
  transfer: 'Send a transfer',
};
const VERBS: Record<MoneyAction, string> = {
  deposit: 'Deposit',
  withdraw: 'Withdraw',
  transfer: 'Send',
};
// Where the money comes from or goes. This is the bank staff's screen: a deposit is money
// the customer brings in from outside our system, a withdrawal is money they take out of it.
const DESCRIPTIONS: Record<MoneyAction, string> = {
  deposit: 'Money the customer brings in.',
  withdraw: 'Money the customer takes out.',
  transfer: 'Money goes to another account at this bank.',
};

const DONE: Record<MoneyAction, string> = {
  deposit: 'deposited',
  withdraw: 'withdrawn',
  transfer: 'sent',
};

type Props = {
  action: MoneyAction | null; // null: closed
  account: Account;
  onClose: () => void;
};

export function MoneyDialog({ action, account, onClose }: Props) {
  return (
    <Dialog
      open={action !== null}
      onClose={onClose}
      title={action ? TITLES[action] : ''}
      description={action ? DESCRIPTIONS[action] : undefined}
    >
      {/* The dialog only shows its content while open, so every opening starts with an
          empty form and a new Idempotency-Key. */}
      {action && <MoneyForm action={action} account={account} onDone={onClose} />}
    </Dialog>
  );
}

function MoneyForm({
  action,
  account,
  onDone,
}: {
  action: MoneyAction;
  account: Account;
  onDone: () => void;
}) {
  const [values, setValues] = useState<MoneyFormValues>(EMPTY_MONEY_FORM);
  const [errors, setErrors] = useState<MoneyFormErrors>({});
  // One key per request. It's renewed when the form changes or an answer is final, and
  // kept when we don't know if the money moved (see outcomeUnknown), so a retry is safe.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const moveMoney = useMoveMoney();

  const transfer = action === 'transfer';
  const targetNumber = digitsOf(values.targetNumber);
  const target = useAccountByNumber(transfer ? targetNumber : '');
  const owner = useCustomer(target.data?.customerId);
  const ownAccounts = useCustomerAccounts(account.customerId);

  // The customer's other accounts that can receive this money: one click to pick them.
  const ownTargets = (ownAccounts.data ?? []).filter(
    (other) =>
      other.id !== account.id && other.currency === account.currency && other.status === 'ACTIVE',
  );

  // What's wrong with the receiver the typed number points to, if anything.
  let lookupError: string | undefined;
  if (transfer && isValidAccountNumber(values.targetNumber)) {
    if (target.isError) {
      lookupError =
        target.error instanceof ApiError && target.error.status === 404
          ? 'No account has this number.'
          : errorMessage(target.error);
    } else if (target.data) {
      lookupError = targetProblem(account, target.data);
    }
  }

  function change(field: keyof MoneyFormValues, value: string) {
    setValues((old) => ({ ...old, [field]: value }));
    setErrors((old) => ({ ...old, [field]: undefined, form: undefined }));
    setIdempotencyKey(crypto.randomUUID()); // a changed form is a different request
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const found = validateMoneyForm(values, action);
    if (transfer && !found.targetNumber) {
      if (lookupError) found.targetNumber = lookupError;
      else if (!target.data) found.targetNumber = 'Wait until the account is found.';
    }
    setErrors(found);
    if (hasErrors(found)) return; // nothing is sent while something is wrong

    const amount = values.amount.trim();
    const description = values.description.trim();
    const body: Record<string, string> =
      transfer && target.data
        ? { sourceAccountId: account.id, targetAccountId: target.data.id, amount }
        : { accountId: account.id, amount };
    if (description) body.description = description;

    moveMoney.mutate(
      { action, body, idempotencyKey },
      {
        onSuccess: (transaction) => {
          showToast(
            `${formatMoney(transaction.amount, transaction.currency)} ${DONE[action]} · ${transaction.referenceNo}`,
          );
          onDone();
        },
        onError: (error) => {
          // A final answer ("not enough balance"): trying again is a new request.
          if (!outcomeUnknown(error)) setIdempotencyKey(crypto.randomUUID());
          setErrors(errorsFromApi(error, action));
        },
      },
    );
  }

  const busy = moveMoney.isPending;
  const amountIsValid = !validateMoneyForm(values, 'deposit').amount;
  const targetError = errors.targetNumber ?? lookupError;

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <AccountTile label={action === 'deposit' ? 'Into' : 'From'} account={account} />

      {transfer && (
        <div className="flex flex-col gap-2">
          <TextField
            label="To account"
            name="targetNumber"
            inputMode="numeric"
            autoComplete="off"
            placeholder="1000 0000 05"
            className="tabular-nums"
            value={values.targetNumber}
            onChange={(event) => change('targetNumber', event.target.value)}
            error={targetError}
            hint={
              target.data && !lookupError ? (
                <span className="flex items-center gap-1.5 text-sm text-green">
                  <CheckIcon />
                  {owner.data?.fullName ?? '…'} · {CURRENCY_NAMES[target.data.currency]} account
                </span>
              ) : target.isLoading ? (
                'Looking up the account…'
              ) : (
                'The 10-digit account number of the receiver.'
              )
            }
          />
          {ownTargets.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted">Own accounts:</span>
              {ownTargets.map((other) => {
                const picked = targetNumber === other.accountNumber;
                return (
                  <button
                    key={other.id}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => change('targetNumber', formatAccountNumber(other.accountNumber))}
                    className={`h-8 rounded-full px-3 text-xs tabular-nums transition-[background-color,color,transform] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.96] ${
                      picked ? 'bg-forest text-lime' : 'bg-bg text-muted hover:text-ink'
                    }`}
                  >
                    {formatAccountNumber(other.accountNumber)} ·{' '}
                    {formatMoney(other.balance, other.currency)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <TextField
        label={`Amount in ${CURRENCY_NAMES[account.currency].toLowerCase()}`}
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        className="tabular-nums"
        value={values.amount}
        onChange={(event) => change('amount', event.target.value)}
        error={errors.amount}
      />
      <TextField
        label={
          <>
            Description <span className="font-normal text-muted">(optional)</span>
          </>
        }
        name="description"
        autoComplete="off"
        maxLength={255}
        placeholder={transfer ? 'Rent for December' : undefined}
        value={values.description}
        onChange={(event) => change('description', event.target.value)}
        error={errors.description}
      />

      {errors.form && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-danger-bg px-3.5 py-3 text-sm text-danger"
        >
          <AlertIcon className="mt-0.5" />
          {errors.form}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        {/* The button says exactly what will happen: "Send ₺250.00". Disabled while
            sending, so a double click can't send twice (the key would stop it anyway). */}
        <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
          {busy
            ? 'Sending…'
            : amountIsValid
              ? `${VERBS[action]} ${formatMoney(values.amount.trim(), account.currency)}`
              : VERBS[action]}
        </Button>
      </div>
    </form>
  );
}

// The account the money goes into or comes from, as one tile (like the selected account
// tab on the page): the number never breaks across lines, and the balance is right there.
function AccountTile({ label, account }: { label: string; account: Account }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-lime-soft px-4 py-3">
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-white/70 font-semibold text-lime-ink"
      >
        {CURRENCY_SYMBOLS[account.currency]}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs text-lime-ink">{label}</span>
        <span className="text-sm font-medium whitespace-nowrap tabular-nums">
          {account.currency} · {formatAccountNumber(account.accountNumber)}
        </span>
      </span>
      <span className="ml-auto flex flex-col text-right">
        <span className="text-xs text-lime-ink">Balance</span>
        <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
          {formatMoney(account.balance, account.currency)}
        </span>
      </span>
    </div>
  );
}
