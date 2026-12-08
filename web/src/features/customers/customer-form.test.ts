import { describe, expect, it } from 'vitest';
import { EMPTY_CUSTOMER_FORM, toNewCustomer, validateCustomer } from './customer-form';

const valid = { fullName: 'Ayşe Yılmaz', email: 'ayse@mail.com', phone: '' };

describe('validateCustomer', () => {
  it('accepts a valid customer, with or without a phone', () => {
    expect(validateCustomer(valid)).toEqual({});
    expect(validateCustomer({ ...valid, phone: '+90 532 123 45 67' })).toEqual({});
  });

  it('asks for the name and the email', () => {
    expect(validateCustomer(EMPTY_CUSTOMER_FORM)).toEqual({
      fullName: 'Enter the full name.',
      email: 'Enter the email address.',
    });
  });

  it('treats a name of only spaces as empty', () => {
    expect(validateCustomer({ ...valid, fullName: '   ' }).fullName).toBe('Enter the full name.');
  });

  it.each(['ayse', 'ayse@', 'ayse@mail', 'ay se@mail.com'])('rejects the email "%s"', (email) => {
    expect(validateCustomer({ ...valid, email }).email).toBe(
      'Enter an email like name@example.com.',
    );
  });

  it.each(['12345', 'abc1234567', '+90-532-123'])('rejects the phone "%s"', (phone) => {
    expect(validateCustomer({ ...valid, phone }).phone).toBeDefined();
  });

  it('allows names up to 200 characters, like the API', () => {
    expect(validateCustomer({ ...valid, fullName: 'a'.repeat(200) })).toEqual({});
    expect(validateCustomer({ ...valid, fullName: 'a'.repeat(201) }).fullName).toBeDefined();
  });
});

describe('toNewCustomer', () => {
  it('trims the values and leaves out an empty phone', () => {
    expect(toNewCustomer({ fullName: ' Ayşe ', email: ' ayse@mail.com ', phone: '  ' })).toEqual({
      fullName: 'Ayşe',
      email: 'ayse@mail.com',
    });
  });

  it('sends the phone when there is one', () => {
    expect(toNewCustomer({ ...valid, phone: '+90 532 123 45 67' }).phone).toBe('+90 532 123 45 67');
  });
});
