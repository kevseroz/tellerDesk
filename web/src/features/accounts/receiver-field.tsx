import { useAccountByNumber, useAccountSearch, useCustomerAccounts } from '../../api/accounts';
import { ApiError, errorMessage } from '../../api/client';
import { useCustomer } from '../../api/customers';
import type { Account } from '../../api/types';
import { CheckIcon } from '../../components/icons';
import { TextField } from '../../components/ui/text-field';
import { CURRENCY_NAMES, formatAccountNumber, formatMoney } from '../../format';
import { useDebouncedValue } from '../../use-debounced-value';
import { digitsOf, isValidAccountNumber, targetProblem } from './money-form';

export type Receiver = ReturnType<typeof useReceiver>;

// The account a full 10-digit number points to, its owner, and what's wrong with it as a
// receiver (if anything). The form uses it to send; the field below uses it to show it.
// An empty `typed` (not a transfer) looks nothing up.
export function useReceiver(source: Account, typed: string) {
  const lookup = useAccountByNumber(digitsOf(typed));
  const owner = useCustomer(lookup.data?.customerId);

  let problem: string | undefined;
  if (isValidAccountNumber(typed)) {
    if (lookup.isError) {
      problem =
        lookup.error instanceof ApiError && lookup.error.status === 404
          ? 'No account has this number.'
          : errorMessage(lookup.error);
    } else if (lookup.data) {
      problem = targetProblem(source, lookup.data);
    }
  }

  return {
    account: lookup.data,
    ownerName: owner.data?.fullName,
    problem,
    isLookingUp: lookup.isLoading,
  };
}

type Props = {
  source: Account; // the account the money leaves
  value: string;
  onChange: (value: string) => void;
  receiver: Receiver;
  error: string | undefined;
};

// "To account": type a name or part of a number to search, or a full number to look it
// up. The customer's own other accounts are one click away under it.
export function ReceiverField({ source, value, onChange, receiver, error }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label="To account"
        name="targetNumber"
        autoComplete="off"
        placeholder="Name or account number"
        className="tabular-nums"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        error={error}
        hint={
          receiver.account && !receiver.problem ? (
            <span className="flex items-center gap-1.5 text-sm text-green">
              <CheckIcon />
              {receiver.ownerName ?? '…'} · {CURRENCY_NAMES[receiver.account.currency]} account
            </span>
          ) : receiver.isLookingUp ? (
            'Looking up the account…'
          ) : (
            "Type the receiver's name or account number."
          )
        }
      />
      {/* Not a full account number yet: search by name or part of the number. Picking a
          result fills in its number, and useReceiver takes over (same checks as typing it). */}
      <AccountMatches
        source={source}
        text={isValidAccountNumber(value) ? '' : value.trim()}
        onPick={onChange}
      />
      <OwnAccounts source={source} value={value} onPick={onChange} />
    </div>
  );
}

// The accounts that match what's typed, from 2 characters on.
function AccountMatches({
  source,
  text,
  onPick,
}: {
  source: Account;
  text: string;
  onPick: (accountNumber: string) => void;
}) {
  const debounced = useDebouncedValue(text);
  const search = useAccountSearch(debounced, source.currency);
  const waiting = debounced !== text || search.isFetching;
  const matches = (search.data ?? []).filter((match) => match.id !== source.id);

  if (text.length < 2) return null;

  return (
    <div className="rounded-xl bg-bg p-1">
      {search.isError ? (
        <p className="px-3 py-2 text-sm text-danger">{errorMessage(search.error)}</p>
      ) : matches.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted">
          {waiting ? 'Searching…' : `No ${source.currency} account matches “${text}”.`}
        </p>
      ) : (
        <ul
          aria-label="Matching accounts"
          className={`flex max-h-56 flex-col gap-0.5 overflow-y-auto transition-opacity duration-150 ${waiting ? 'opacity-60' : ''}`}
        >
          {matches.map((match) => {
            const passive = match.status === 'PASSIVE';
            return (
              <li key={match.id}>
                {/* A passive account is listed but can't be picked: the label says why. */}
                <button
                  type="button"
                  disabled={passive}
                  onClick={() => onPick(formatAccountNumber(match.accountNumber))}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors duration-150 ease-out hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:text-muted disabled:hover:bg-transparent"
                >
                  <span title={match.customerName} className="min-w-0 truncate font-medium">
                    {match.customerName}
                  </span>
                  {passive && <span className="shrink-0 text-xs">· Passive</span>}
                  <span className="ml-auto shrink-0 whitespace-nowrap text-muted tabular-nums">
                    {match.currency} · {formatAccountNumber(match.accountNumber)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {/* Read out by screen readers when the results change. */}
      <p role="status" className="sr-only">
        {!waiting && !search.isError && `${matches.length} accounts found`}
      </p>
    </div>
  );
}

// The customer's other accounts that can receive this money: one click to pick them.
function OwnAccounts({
  source,
  value,
  onPick,
}: {
  source: Account;
  value: string;
  onPick: (accountNumber: string) => void;
}) {
  const accounts = useCustomerAccounts(source.customerId);
  const targets = (accounts.data ?? []).filter(
    (other) =>
      other.id !== source.id && other.currency === source.currency && other.status === 'ACTIVE',
  );

  if (targets.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted">Own accounts:</span>
      {targets.map((other) => {
        const picked = digitsOf(value) === other.accountNumber;
        return (
          <button
            key={other.id}
            type="button"
            aria-pressed={picked}
            onClick={() => onPick(formatAccountNumber(other.accountNumber))}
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
  );
}
