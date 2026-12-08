import { useState, type FormEvent } from 'react';
import { useCreateCustomer } from '../../api/customers';
import { ApiError, errorMessage, fieldErrorsFrom } from '../../api/client';
import type { Customer } from '../../api/types';
import { AlertIcon } from '../../components/icons';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { TextField } from '../../components/ui/text-field';
import {
  EMPTY_CUSTOMER_FORM,
  toNewCustomer,
  validateCustomer,
  type CustomerFormErrors,
  type CustomerFormValues,
} from './customer-form';

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: (customer: Customer) => void;
};

export function NewCustomerDialog({ open, onClose, onCreated }: Props) {
  const [values, setValues] = useState<CustomerFormValues>(EMPTY_CUSTOMER_FORM);
  const [errors, setErrors] = useState<CustomerFormErrors>({});
  const [formError, setFormError] = useState<string>();
  const createCustomer = useCreateCustomer();

  // Typing into a field clears that field's error: the user is fixing it.
  function change(field: keyof CustomerFormValues, value: string) {
    setValues((old) => ({ ...old, [field]: value }));
    setErrors((old) => ({ ...old, [field]: undefined }));
  }

  function close() {
    setValues(EMPTY_CUSTOMER_FORM);
    setErrors({});
    setFormError(undefined);
    createCustomer.reset();
    onClose();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(undefined);

    const found = validateCustomer(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return; // nothing is sent while a field is wrong

    createCustomer.mutate(toNewCustomer(values), {
      onSuccess: (customer) => {
        close();
        onCreated(customer);
      },
      onError: (error) => {
        // Errors that belong to one field are shown under that field.
        if (error instanceof ApiError && error.code === 'EMAIL_ALREADY_EXISTS') {
          setErrors({ email: 'A customer with this email already exists.' });
          return;
        }
        const fields = fieldErrorsFrom(error);
        if (Object.keys(fields).length > 0) {
          setErrors(fields);
          return;
        }
        setFormError(errorMessage(error)); // everything else: above the buttons
      },
    });
  }

  const busy = createCustomer.isPending;

  return (
    <Dialog
      open={open}
      onClose={close}
      title="New customer"
      description="Accounts can be opened for the customer after this."
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <TextField
          label="Full name"
          name="fullName"
          autoComplete="off"
          value={values.fullName}
          onChange={(event) => change('fullName', event.target.value)}
          error={errors.fullName}
        />
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="off"
          spellCheck={false}
          value={values.email}
          onChange={(event) => change('email', event.target.value)}
          error={errors.email}
        />
        <TextField
          label={
            <>
              Phone <span className="font-normal text-muted">(optional)</span>
            </>
          }
          name="phone"
          type="tel"
          autoComplete="off"
          placeholder="+90 532 123 45 67"
          value={values.phone}
          onChange={(event) => change('phone', event.target.value)}
          error={errors.phone}
        />

        {formError && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-danger-bg px-3.5 py-3 text-sm text-danger"
          >
            <AlertIcon className="mt-0.5" />
            {formError}
          </p>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Creating…' : 'Create customer'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
