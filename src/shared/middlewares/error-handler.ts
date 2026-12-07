import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, NotFoundError, ValidationError } from '../errors';

// Runs when no route matched the URL.
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path}`));
};

// The ONE place where errors become HTTP responses.
// Express knows this is an error handler because it has 4 parameters.
// In Express 5, a rejected promise in an async route also ends up here.
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const appError = toAppError(error);

  if (!appError) {
    // An error we did not expect = a bug. Log the full error (pino-http adds
    // res.err to the request's log line), but never send internal details
    // like SQL or stack traces to the client.
    res.err = error;
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    return;
  }

  res.status(appError.statusCode).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details !== undefined && { details: appError.details }),
    },
  });
};

// Converts the known error types into an AppError. Returns undefined for anything else.
function toAppError(error: unknown): AppError | undefined {
  if (error instanceof AppError) {
    return error;
  }

  // Thrown by schema.parse(...) in a controller.
  if (error instanceof ZodError) {
    return new ValidationError(
      'Request is invalid',
      error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }

  // Thrown by express.json() when the body is not valid JSON.
  if (isBodyParserError(error)) {
    if (error.type === 'entity.parse.failed') {
      return new ValidationError('Request body is not valid JSON');
    }
    return new AppError(error.status, 'BAD_REQUEST', error.message);
  }

  return undefined;
}

// express.json() errors have a "type" and a 4xx "status" (e.g. 413 body too large).
function isBodyParserError(
  error: unknown,
): error is { type: string; status: number; message: string } {
  return (
    error instanceof Error &&
    'type' in error &&
    typeof error.type === 'string' &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status >= 400 &&
    error.status < 500
  );
}
