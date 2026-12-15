// Every error the API returns on purpose is an AppError.
// Services throw them; the error middleware turns them into HTTP responses.
// Services never deal with status codes or `res` themselves.
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name; // e.g. "NotFoundError" in logs and stack traces
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

// 400: the request itself is wrong (bad JSON, missing field, wrong type).
export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

// 401: not logged in (no session, or it ended), or a login that failed.
// The code tells them apart: UNAUTHORIZED, INVALID_CREDENTIALS, USER_INACTIVE.
export class UnauthorizedError extends AppError {
  constructor(code = 'UNAUTHORIZED', message = 'You are not logged in, or your session has ended') {
    super(401, code, message);
  }
}

// 403: we know who is asking (or where the request comes from), and the answer is no.
export class ForbiddenError extends AppError {
  constructor(code: string, message: string) {
    super(403, code, message);
  }
}

// 404: e.g. new NotFoundError('Customer', id)
export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    super(404, 'NOT_FOUND', `${resource} not found`, id ? { id } : undefined);
  }
}

// 409: clashes with existing data, e.g. DUPLICATE_EMAIL.
export class ConflictError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(409, code, message, details);
  }
}

// 422: the request is valid, but a business rule says no,
// e.g. INSUFFICIENT_FUNDS, ACCOUNT_PASSIVE, CURRENCY_MISMATCH.
export class BusinessRuleError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(422, code, message, details);
  }
}

// 429: too many attempts in a short time, e.g. failed logins.
export class TooManyRequestsError extends AppError {
  constructor(message: string) {
    super(429, 'TOO_MANY_REQUESTS', message);
  }
}
