import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  Account,
  AccountMatch,
  AccountReport,
  AccountStatus,
  Currency,
  HistoryEntry,
  Paginated,
  TransactionType,
} from './types';

export const HISTORY_PAGE_SIZE = 20;

// Everything about accounts starts with 'accounts'. After money moves or a status
// changes, invalidateQueries({ queryKey: ['accounts'] }) refreshes all of it.
export const accountKeys = {
  all: ['accounts'] as const,
  ofCustomer: (customerId: string) => ['accounts', 'of-customer', customerId] as const,
  detail: (id: string) => ['accounts', 'detail', id] as const,
  byNumber: (accountNumber: string) => ['accounts', 'by-number', accountNumber] as const,
  search: (search: string, currency: Currency) => ['accounts', 'search', currency, search] as const,
  history: (id: string, query: HistoryQuery) => ['accounts', 'history', id, query] as const,
  report: (id: string, from: string, to: string) => ['accounts', 'report', id, from, to] as const,
};

const accountPath = (id: string) => `/accounts/${encodeURIComponent(id)}`;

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

export function useAccount(id: string) {
  return useQuery({
    queryKey: accountKeys.detail(id),
    queryFn: () => apiRequest<Account>(accountPath(id)),
  });
}

// The account with this 10-digit number (e.g. the receiver of a transfer). Nothing is
// asked until all 10 digits are there; a 404 means no account has the number.
export function useAccountByNumber(accountNumber: string) {
  return useQuery({
    queryKey: accountKeys.byNumber(accountNumber),
    queryFn: () => apiRequest<Account>(`/accounts/by-number/${accountNumber}`),
    enabled: /^\d{10}$/.test(accountNumber),
  });
}

// Accounts in this currency whose owner name or number contains `search`: for finding the
// receiver of a transfer. Nothing is asked below 2 characters (the API's minimum).
// keepPreviousData: the old list stays while the next one loads, so it doesn't flicker.
export function useAccountSearch(search: string, currency: Currency) {
  return useQuery({
    queryKey: accountKeys.search(search, currency),
    queryFn: () =>
      apiRequest<{ data: AccountMatch[] }>('/accounts', { query: { search, currency } }).then(
        (response) => response.data,
      ),
    enabled: search.length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useUpdateAccountStatus(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: AccountStatus) =>
      apiRequest<Account>(`${accountPath(id)}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: (account) => {
      // The answer IS the updated account: swap it into the customer's account list at
      // once (the page shows it from there), then refresh everything about accounts.
      queryClient.setQueryData<Account[]>(accountKeys.ofCustomer(account.customerId), (list) =>
        list?.map((item) => (item.id === account.id ? account : item)),
      );
      return queryClient.invalidateQueries({ queryKey: accountKeys.all });
    },
  });
}

// The query string of the history endpoint. Empty strings are left out by apiRequest.
export type HistoryQuery = {
  page: number;
  from: string;
  to: string;
  type: TransactionType | '';
  minAmount: string;
  maxAmount: string;
  sortBy: 'createdAt' | 'amount';
  sortOrder: 'asc' | 'desc';
};

export function useAccountHistory(id: string, query: HistoryQuery) {
  return useQuery({
    queryKey: accountKeys.history(id, query),
    queryFn: () =>
      apiRequest<Paginated<HistoryEntry>>(`${accountPath(id)}/transactions`, {
        query: { ...query, pageSize: HISTORY_PAGE_SIZE },
      }),
    placeholderData: keepPreviousData, // keep the rows while a new filter loads
  });
}

// Money in / out of the account between two days (YYYY-MM-DD, both included).
export function useAccountReport(id: string, from: string, to: string) {
  return useQuery({
    queryKey: accountKeys.report(id, from, to),
    queryFn: () => apiRequest<AccountReport>(`/reports${accountPath(id)}`, { query: { from, to } }),
  });
}
