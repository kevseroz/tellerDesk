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
