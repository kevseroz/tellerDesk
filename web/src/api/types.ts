// The shapes the API sends back (docs/openapi.yaml). Dates arrive as ISO strings.

// The logged-in bank employee (GET /api/auth/me).
export type StaffUser = {
  id: string;
  email: string;
  fullName: string;
  role: 'TELLER' | 'ADMIN';
};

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

// A search result when picking the receiver of a transfer: who owns it, no balance.
export type AccountMatch = {
  id: string;
  accountNumber: string;
  currency: Currency;
  status: AccountStatus;
  customerId: string;
  customerName: string;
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

// ---- Reports (GET /api/reports/...). Money stays a string, like everywhere else.

export type PeriodKind = 'day' | 'week' | 'month';

export type FailureReason =
  'INSUFFICIENT_FUNDS' | 'SOURCE_ACCOUNT_PASSIVE' | 'TARGET_ACCOUNT_PASSIVE' | 'CURRENCY_MISMATCH';

// One currency's totals. In = deposits, out = withdrawals; transfers stay inside the bank.
export type CurrencySummary = {
  currency: Currency;
  totalIn: string;
  totalOut: string;
  net: string;
  transferTotal: string;
  depositCount: number;
  withdrawalCount: number;
  transferCount: number;
};

// One period (its first day) of one currency. Only periods with transactions are sent.
export type PeriodRow = {
  period: string; // "2026-12-07"
  currency: Currency;
  transactionCount: number;
  successCount: number;
  failedCount: number;
  totalIn: string;
  totalOut: string;
  transferTotal: string;
};

export type StatusCounts = {
  total: number;
  success: number;
  failed: number;
  pending: number;
  successRate: number | null; // percent, null when nothing has finished
};

export type StatusReport = {
  overall: StatusCounts;
  byType: (StatusCounts & { type: TransactionType })[];
  failureReasons: { reason: FailureReason; count: number }[];
};
