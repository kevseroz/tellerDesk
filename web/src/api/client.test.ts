import { describe, expect, it, vi } from 'vitest';
import { getApiKey, saveApiKey, wasApiKeyRejected } from './api-key';
import { ApiError, apiRequest, errorMessage, fieldErrorsFrom } from './client';

// Replaces the browser's fetch with a fake that answers with the given status and body.
function fakeFetch(status: number, body?: unknown) {
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const fetchMock = vi.fn(async () => new Response(text || null, { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function sentRequest(fetchMock: ReturnType<typeof fakeFetch>) {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string> };
}

// Runs the request and returns the ApiError it throws.
async function apiErrorFrom(request: Promise<unknown>): Promise<ApiError> {
  const error = await request.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('apiRequest', () => {
  it('sends the saved API key and returns the JSON answer', async () => {
    saveApiKey('saved-key');
    const fetchMock = fakeFetch(200, { data: [] });

    const result = await apiRequest('/customers');

    expect(result).toEqual({ data: [] });
    const { url, headers } = sentRequest(fetchMock);
    expect(url).toBe('/api/customers');
    expect(headers['X-API-Key']).toBe('saved-key');
  });

  it('builds the query string and leaves out empty values', async () => {
    const fetchMock = fakeFetch(200, {});

    await apiRequest('/customers', { query: { page: 2, search: '', pageSize: undefined } });

    expect(sentRequest(fetchMock).url).toBe('/api/customers?page=2');
  });

  it('sends a body as JSON', async () => {
    const fetchMock = fakeFetch(201, {});

    await apiRequest('/customers', { method: 'POST', body: { fullName: 'Ayşe' } });

    const { init, headers } = sentRequest(fetchMock);
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"fullName":"Ayşe"}');
    expect(headers['Content-Type']).toBe('application/json');
  });

  it("turns the API's error answer into an ApiError with its code and message", async () => {
    fakeFetch(422, {
      error: {
        code: 'INSUFFICIENT_FUNDS',
        message: 'Insufficient funds',
        details: { available: '5.00' },
      },
    });

    const error = await apiErrorFrom(apiRequest('/transactions/withdraw', { method: 'POST' }));

    expect(error.status).toBe(422);
    expect(error.code).toBe('INSUFFICIENT_FUNDS');
    expect(error.message).toBe('Insufficient funds');
    expect(error.details).toEqual({ available: '5.00' });
  });

  it('handles an error answer that is not our JSON (e.g. a proxy page)', async () => {
    fakeFetch(502, '<html>Bad Gateway</html>');

    const error = await apiErrorFrom(apiRequest('/customers'));

    expect(error.status).toBe(502);
    expect(error.code).toBe('HTTP_502');
  });

  it('reports a NETWORK_ERROR when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error = await apiErrorFrom(apiRequest('/customers'));

    expect(error.status).toBe(0);
    expect(error.code).toBe('NETWORK_ERROR');
  });

  it('forgets the saved key when the API rejects it (401)', async () => {
    saveApiKey('old-key');
    fakeFetch(401, { error: { code: 'UNAUTHORIZED', message: 'Missing or invalid API key' } });

    await apiErrorFrom(apiRequest('/customers'));

    expect(getApiKey()).toBeNull();
    expect(wasApiKeyRejected()).toBe(true);
  });

  it('keeps the saved key when only a key being tested is rejected', async () => {
    saveApiKey('good-key');
    const fetchMock = fakeFetch(401, { error: { code: 'UNAUTHORIZED', message: 'x' } });

    await apiErrorFrom(apiRequest('/customers', { apiKey: 'typo-key' }));

    expect(sentRequest(fetchMock).headers['X-API-Key']).toBe('typo-key');
    expect(getApiKey()).toBe('good-key');
  });
});

describe('errorMessage', () => {
  it("shows the API's message for errors the user can fix", () => {
    expect(errorMessage(new ApiError(422, 'ACCOUNT_PASSIVE', 'Account is passive'))).toBe(
      'Account is passive',
    );
  });

  it('shows a calm general message for server errors', () => {
    expect(errorMessage(new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong'))).toBe(
      'Something went wrong on the server. Try again in a moment.',
    );
  });

  it('has a fallback for errors that are not from the API', () => {
    expect(errorMessage(new Error('boom'))).toBe('Something unexpected went wrong.');
  });
});

describe('fieldErrorsFrom', () => {
  it("turns the API's validation details into one message per field", () => {
    const error = new ApiError(400, 'VALIDATION_ERROR', 'Request is invalid', [
      { path: 'email', message: 'Invalid email address' },
      { path: 'email', message: 'Too long' },
      { path: 'phone', message: 'Invalid phone number' },
    ]);
    expect(fieldErrorsFrom(error)).toEqual({
      email: 'Invalid email address',
      phone: 'Invalid phone number',
    });
  });

  it('returns nothing for other errors', () => {
    expect(fieldErrorsFrom(new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'x'))).toEqual({});
    expect(fieldErrorsFrom(new Error('boom'))).toEqual({});
  });
});
