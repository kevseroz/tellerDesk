import type { NewCustomer } from '../../api/customers';

export type CustomerFormValues = { fullName: string; email: string; phone: string };
export type CustomerFormErrors = Partial<Record<keyof CustomerFormValues, string>>;

export const EMPTY_CUSTOMER_FORM: CustomerFormValues = { fullName: '', email: '', phone: '' };

// Same rules as the API (src/modules/customers/customer.schemas.ts), checked in the
// browser first so the user gets an answer at once. The API still checks everything:
// the browser's check is for speed, the server's check is for safety.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 ]{7,20}$/;

export function validateCustomer(values: CustomerFormValues): CustomerFormErrors {
  const errors: CustomerFormErrors = {};
  const fullName = values.fullName.trim();
  const email = values.email.trim();
  const phone = values.phone.trim();

  if (!fullName) errors.fullName = 'Enter the full name.';
  else if (fullName.length > 200) errors.fullName = 'Use at most 200 characters.';

  if (!email) errors.email = 'Enter the email address.';
  else if (!EMAIL.test(email) || email.length > 254)
    errors.email = 'Enter an email like name@example.com.';

  if (phone && !PHONE.test(phone)) errors.phone = 'Use 7–20 digits, spaces and an optional +.';

  return errors;
}

// The request body: trimmed, and no phone field at all when it was left empty.
export function toNewCustomer(values: CustomerFormValues): NewCustomer {
  const phone = values.phone.trim();
  return {
    fullName: values.fullName.trim(),
    email: values.email.trim(),
    ...(phone && { phone }),
  };
}
