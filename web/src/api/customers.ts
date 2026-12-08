import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { Customer, Paginated } from './types';

const PAGE_SIZE = 20;

export type CustomerListParams = { page: number; search: string };

export type NewCustomer = {
  fullName: string;
  email: string;
  phone?: string;
};

// Cache keys. Everything about customers starts with 'customers', so one
// invalidateQueries({ queryKey: ['customers'] }) marks all of it as old.
export const customerKeys = {
  all: ['customers'] as const,
  list: (params: CustomerListParams) => ['customers', 'list', params] as const,
  detail: (id: string) => ['customers', 'detail', id] as const,
};

export function useCustomers(params: CustomerListParams) {
  return useQuery({
    queryKey: customerKeys.list(params),
    queryFn: () =>
      apiRequest<Paginated<Customer>>('/customers', {
        query: { page: params.page, pageSize: PAGE_SIZE, search: params.search },
      }),
    // While the next page or a new search loads, keep showing the current rows
    // instead of jumping back to an empty loading state.
    placeholderData: keepPreviousData,
  });
}

// `id` can be undefined while it is still loading from somewhere else (the account page
// learns the customer id from the account). Then nothing is requested yet.
export function useCustomer(id: string | undefined) {
  return useQuery({
    queryKey: customerKeys.detail(id ?? ''),
    queryFn: () => apiRequest<Customer>(`/customers/${encodeURIComponent(id ?? '')}`),
    enabled: Boolean(id),
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewCustomer) =>
      apiRequest<Customer>('/customers', { method: 'POST', body: input }),
    // A new customer changes every customer list: load them again.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: customerKeys.all }),
  });
}
