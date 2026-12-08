// The shapes the API sends back (docs/openapi.yaml). Dates arrive as ISO strings.

export type Customer = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
};

// Every list endpoint answers like this (src/shared/pagination.ts).
export type Paginated<T> = {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export const CURRENCIES = ['TRY', 'USD', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];
export type AccountStatus = 'ACTIVE' | 'PASSIVE';

export type Account = {
  id: string;
  customerId: string;
  accountNumber: string; // 10 digits
  currency: Currency;
  balance: string; // money is a decimal string like "1250.50", never a JS number
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
};

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';

// One line of an account's statement (read from the ledger on the server).
export type HistoryEntry = {
  id: string;
  referenceNo: string; // e.g. TRX-20261208-00000042
  type: TransactionType;
  direction: 'CREDIT' | 'DEBIT'; // money in / money out
  amount: string;
  balanceAfter: string;
  currency: Currency;
  description: string | null;
  counterpartyAccountId: string | null; // the other account of a transfer
  createdAt: string;
};

// GET /reports/accounts/:id: openingBalance + totalIn - totalOut = closingBalance
export type AccountReport = {
  accountId: string;
  currency: Currency;
  from: string | null;
  to: string | null;
  openingBalance: string;
  totalIn: string;
  totalOut: string;
  closingBalance: string;
};

// A money request's result (POST /api/transactions/...). Only the fields the app uses.
export type Transaction = {
  id: string;
  referenceNo: string;
  type: TransactionType;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
  amount: string;
  currency: Currency;
};
