import { forgetApiKey, getApiKey } from './api-key';

// Every failed request becomes an ApiError, whatever went wrong.
// The API always answers errors as { error: { code, message, details? } }
// (src/shared/middlewares/error-handler.ts), so the code and message come straight from it.
export class ApiError extends Error {
  readonly status: number; // HTTP status, or 0 when the server could not be reached
  readonly code: string; // e.g. INSUFFICIENT_FUNDS, VALIDATION_ERROR, NETWORK_ERROR
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type QueryValue = string | number | undefined;

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH';
  query?: Record<string, QueryValue>;
  body?: unknown;
  headers?: Record<string, string>;
  // Only the API key screen passes a key, to test it before saving it.
  apiKey?: string;
};

// The one function that talks to the API. The rest of the app never calls fetch itself.
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, headers } = options;
  const apiKey = options.apiKey ?? getApiKey();

  let response: Response;
  try {
    response = await fetch(`/api${path}${toQueryString(query)}`, {
      method,
      headers: {
        ...(apiKey && { 'X-API-Key': apiKey }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // fetch only throws when there is no answer at all: offline, server down, DNS...
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.');
  }

  const data = await readJson(response);

  if (!response.ok) {
    // The saved key stopped working (for example it was changed on the server):
    // forget it, so the app shows the key screen again.
    if (response.status === 401 && options.apiKey === undefined) {
      forgetApiKey({ rejectedByApi: true });
    }
    if (isErrorBody(data)) {
      const { code, message, details } = data.error;
      throw new ApiError(response.status, code, message, details);
    }
    // Not our JSON error, e.g. an HTML page from a proxy when the API is down.
    throw new ApiError(
      response.status,
      `HTTP_${response.status}`,
      `Request failed (${response.status}).`,
    );
  }

  return data as T;
}

// The text to show a person for any error.
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // 5xx messages are deliberately vague on the server ("Something went wrong").
    if (error.status >= 500) return 'Something went wrong on the server. Try again in a moment.';
    return error.message;
  }
  return 'Something unexpected went wrong.';
}

// True when the thing asked for doesn't exist: 404, or 400 for an id that isn't even a
// valid id (someone typed a wrong URL). Detail pages show "not found" for both.
export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.code === 'VALIDATION_ERROR');
}

// The per-field messages of a 400 VALIDATION_ERROR, as { fieldName: message }.
// The API sends them as details: [{ path: 'email', message: '...' }].
export function fieldErrorsFrom(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return {};
  if (!Array.isArray(error.details)) return {};

  const fields: Record<string, string> = {};
  for (const issue of error.details) {
    if (typeof issue?.path === 'string' && typeof issue?.message === 'string' && issue.path) {
      fields[issue.path] ??= issue.message; // keep the first message per field
    }
  }
  return fields;
}

// { page: 2, search: undefined } -> "?page=2". Empty values are left out.
function toQueryString(query: Record<string, QueryValue> = {}): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(name, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

// The body as JSON, or undefined when it is empty or not JSON.
async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isErrorBody(
  data: unknown,
): data is { error: { code: string; message: string; details?: unknown } } {
  if (typeof data !== 'object' || data === null || !('error' in data)) return false;
  const error = data.error;
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}
