import { z } from 'zod';

export const MAX_PAGE_SIZE = 100;

// Query string values are always strings ("?page=2"), so z.coerce turns them into numbers.
// pageSize has a maximum, so nobody can ask for a million rows in one request.
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export type Page<T> = {
  items: T[];
  total: number;
};

// The response shape of every list endpoint.
export function toPaginatedResponse<T>(page: Page<T>, query: PaginationQuery) {
  return {
    data: page.items,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total: page.total,
      totalPages: Math.ceil(page.total / query.pageSize),
    },
  };
}

// In LIKE patterns "%" and "_" are wildcards. A user searching for "50%" means
// the text "50%", so those characters are escaped with a backslash.
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}
