import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { Account, Currency } from './types';

export const accountKeys = {
  all: ['accounts'] as const,
  ofCustomer: (customerId: string) => ['accounts', 'of-customer', customerId] as const,
};

// All accounts of a customer, oldest first. Not paged: a customer has a handful.
export function useCustomerAccounts(customerId: string) {
  return useQuery({
    queryKey: accountKeys.ofCustomer(customerId),
    queryFn: () =>
      apiRequest<{ data: Account[] }>(`/customers/${encodeURIComponent(customerId)}/accounts`).then(
        (response) => response.data,
      ),
  });
}

export function useOpenAccount(customerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (currency: Currency) =>
      apiRequest<Account>(`/customers/${encodeURIComponent(customerId)}/accounts`, {
        method: 'POST',
        body: { currency },
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountKeys.ofCustomer(customerId) }),
  });
}
