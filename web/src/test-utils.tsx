import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';

// Renders a component like the app does (data cache + router), at the given URL.
// Each test gets a fresh cache, and no retries so a failed request fails at once.
// `path` (e.g. '/customers/:customerId') lets the component read URL params.
export function renderWithProviders(
  ui: ReactNode,
  { url = '/', path }: { url?: string; path?: string } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        {path ? (
          <Routes>
            <Route path={path} element={ui} />
          </Routes>
        ) : (
          ui
        )}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

type FakeAnswer = { status?: number; body?: unknown };

// A fake fetch. `answer` decides the response for each request (method + URL).
export function mockApi(answer: (method: string, url: URL) => FakeAnswer) {
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const { status = 200, body } = answer(method, new URL(input, 'http://localhost'));
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// The request bodies sent with a given method, parsed from JSON.
export function sentBodies(fetchMock: ReturnType<typeof mockApi>, method: string): unknown[] {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? 'GET') === method)
    .map(([, init]) => JSON.parse(String(init?.body)));
}
