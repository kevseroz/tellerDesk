import { useState, type FormEvent } from 'react';
import { useOpenAccount } from '../../api/accounts';
import { errorMessage } from '../../api/client';
import { CURRENCIES, type Account, type Currency } from '../../api/types';
import { AlertIcon } from '../../components/icons';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { CURRENCY_NAMES } from '../../format';

const SYMBOLS: Record<Currency, string> = { TRY: '₺', USD: '$', EUR: '€' };

type Props = {
  customerId: string;
  customerName: string;
  open: boolean;
  onClose: () => void;
  onOpened: (account: Account) => void;
};

export function OpenAccountDialog({ customerId, customerName, open, onClose, onOpened }: Props) {
  const [currency, setCurrency] = useState<Currency>('TRY');
  const openAccount = useOpenAccount(customerId);

  function close() {
    setCurrency('TRY');
    openAccount.reset();
    onClose();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    openAccount.mutate(currency, {
      onSuccess: (account) => {
        close();
        onOpened(account);
      },
    });
  }

  const busy = openAccount.isPending;

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Open an account"
      description={`For ${customerName}. A new account starts with a balance of 0.`}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Real radio buttons, styled as cards: arrow keys move between them, and screen
            readers announce "radio button, 1 of 3". The input itself is visually hidden. */}
        <fieldset>
          <legend className="text-sm font-medium">Currency</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {CURRENCIES.map((code) => (
              <label
                key={code}
                className="relative flex cursor-pointer flex-col items-center gap-1 rounded-2xl px-2 py-3.5 text-center shadow-[inset_0_0_0_1px_var(--color-field)] transition-[background-color,box-shadow] duration-150 has-checked:bg-lime-soft has-checked:shadow-[inset_0_0_0_2px_var(--color-forest)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus hover:bg-hover has-checked:hover:bg-lime-soft"
              >
                <input
                  type="radio"
                  name="currency"
                  value={code}
                  checked={currency === code}
                  onChange={() => setCurrency(code)}
                  className="sr-only"
                />
                <span aria-hidden="true" className="text-xl font-semibold">
                  {SYMBOLS[code]}
                </span>
                <span className="text-sm font-medium">{code}</span>
                <span className="text-xs text-muted">{CURRENCY_NAMES[code]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {openAccount.isError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-danger-bg px-3.5 py-3 text-sm text-danger"
          >
            <AlertIcon className="mt-0.5" />
            {errorMessage(openAccount.error)}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Opening…' : `Open ${currency} account`}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
