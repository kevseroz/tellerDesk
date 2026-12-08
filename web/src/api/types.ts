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
