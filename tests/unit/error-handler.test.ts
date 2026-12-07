import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../src/shared/errors';
import { errorHandler, notFoundHandler } from '../../src/shared/middlewares/error-handler';

// A tiny app with one route that throws the given error.
// The route is async, so this also proves Express 5 catches rejected promises.
function appThatThrows(error: unknown) {
  const app = express();
  app.use(express.json());
  app.post('/test', async () => {
    throw error;
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('turns NotFoundError into 404', async () => {
    const res = await request(appThatThrows(new NotFoundError('Customer', '42'))).post('/test');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Customer not found', details: { id: '42' } },
    });
  });

  it('turns ConflictError into 409', async () => {
    const error = new ConflictError('DUPLICATE_EMAIL', 'Email is already used');
    const res = await request(appThatThrows(error)).post('/test');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_EMAIL');
  });

  it('turns BusinessRuleError into 422', async () => {
    const error = new BusinessRuleError('INSUFFICIENT_FUNDS', 'Account balance is not enough');
    const res = await request(appThatThrows(error)).post('/test');

    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      error: { code: 'INSUFFICIENT_FUNDS', message: 'Account balance is not enough' },
    });
  });

  it('turns a Zod error into 400 with the field that failed', async () => {
    const result = z.object({ email: z.email() }).safeParse({ email: 'not-an-email' });
    const res = await request(appThatThrows(result.error)).post('/test');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([{ path: 'email', message: expect.any(String) }]);
  });

  it('hides the details of unexpected errors', async () => {
    const error = new Error('connection to 10.0.0.5 failed: password authentication');
    const res = await request(appThatThrows(error)).post('/test');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
    expect(res.text).not.toContain('10.0.0.5');
  });

  it('returns 400 for a body that is not valid JSON', async () => {
    const res = await request(appThatThrows(new Error('route should not run')))
      .post('/test')
      .set('Content-Type', 'application/json')
      .send('{ "amount": ');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Request body is not valid JSON',
    });
  });

  it('returns 404 in the same format for an unknown route', async () => {
    const res = await request(appThatThrows(null)).get('/nope');

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'Route GET /nope not found' });
  });
});
