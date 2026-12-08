import type { Account } from '../../api/types';

// Where an account is shown: on its customer's page, with that account's tab selected.
export function accountUrl(account: Pick<Account, 'id' | 'customerId'>): string {
  return `/customers/${account.customerId}/accounts/${account.id}`;
}
