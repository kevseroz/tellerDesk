import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { forgetApiKey, saveApiKey } from './api/api-key';
import { queryClient } from './api/query-client';
import { App } from './app';

function renderApp() {
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

describe('App', () => {
  it('asks for the API key first, then shows the app once a key is saved', async () => {
    renderApp();
    expect(screen.getByRole('heading', { name: 'Connect to the API' })).toBeTruthy();

    act(() => saveApiKey('dev-api-key-change-me'));

    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Customers' })).toBeTruthy(); // "/" -> "/customers"
  });

  it('goes back to the key screen when the key is forgotten', async () => {
    saveApiKey('dev-api-key-change-me');
    renderApp();
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeTruthy();

    act(() => forgetApiKey());

    expect(screen.getByRole('heading', { name: 'Connect to the API' })).toBeTruthy();
  });
});
