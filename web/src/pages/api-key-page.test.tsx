import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { getApiKey } from '../api/api-key';
import { ApiKeyPage } from './api-key-page';

function fakeFetch(status: number) {
  const body = status === 200 ? { data: [] } : { error: { code: 'UNAUTHORIZED', message: 'x' } };
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function submitKey(key: string) {
  const user = userEvent.setup();
  if (key) await user.type(screen.getByLabelText('API key'), key);
  await user.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('ApiKeyPage', () => {
  it('tests the key against the API and saves it when it works', async () => {
    const fetchMock = fakeFetch(200);
    render(<ApiKeyPage />);

    await submitKey('  dev-api-key-change-me  ');

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)['X-API-Key']).toBe('dev-api-key-change-me');
    expect(getApiKey()).toBe('dev-api-key-change-me'); // spaces from copy-paste are trimmed
  });

  it('shows an error and saves nothing when the API rejects the key', async () => {
    fakeFetch(401);
    render(<ApiKeyPage />);

    await submitKey('wrong-key');

    expect(
      await screen.findByText('This API key was not accepted. Check it and try again.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('API key').getAttribute('aria-invalid')).toBe('true');
    expect(getApiKey()).toBeNull();
  });

  it('asks for a key without calling the API when the field is empty', async () => {
    const fetchMock = fakeFetch(200);
    render(<ApiKeyPage />);

    await submitKey('');

    expect(screen.getByText('Enter the API key.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
