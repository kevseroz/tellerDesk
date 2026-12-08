import { useMutation, useQueryClient } from '@tanstack/react-query';
import { accountKeys } from './accounts';
import { reportKeys } from './reports';
import { apiRequest } from './client';
import type { Transaction } from './types';

export type MoneyAction = 'deposit' | 'withdraw' | 'transfer';

export type MoneyRequest = {
  action: MoneyAction;
  // deposit: { accountId, amount }, withdraw: { accountId, amount },
  // transfer: { sourceAccountId, targetAccountId, amount }; description is optional.
  body: Record<string, string>;
  // Made by the form. Sent again unchanged when a request is retried, so the server
  // can tell it's the same request and never moves the money twice.
  idempotencyKey: string;
};

export function useMoveMoney() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, body, idempotencyKey }: MoneyRequest) =>
      apiRequest<Transaction>(`/transactions/${action}`, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    // Settled = success or error. A refused request is recorded as FAILED, and after an
    // unclear error the money may have moved after all: refresh balances, histories and
    // the reports.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: accountKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportKeys.all }),
      ]),
  });
}
