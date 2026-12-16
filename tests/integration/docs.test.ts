import { randomUUID } from 'node:crypto';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OPENAPI_PATH } from '../../src/api-docs';
import {
  createStaffUser,
  createTestApp,
  openAccount,
  postTransaction,
  uniqueEmail,
} from './helpers';

const { app, db, api, adminApi } = createTestApp();

afterAll(async () => {
  await db.destroy();
});

describe('API documentation', () => {
  it('serves Swagger UI at /docs without a login', async () => {
    const res = await request(app).get('/docs/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('serves the spec at /openapi.json without a login', async () => {
    const res = await request(app).get('/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
  });
});

// Contract test: real responses from the real app must match the schemas in
// docs/openapi.yaml. If the code returns a field the docs do not describe correctly
// (missing, wrong type, a status code that is not documented), a test fails here.
describe('responses match docs/openapi.yaml', () => {
  type Spec = { paths: Record<string, Record<string, OperationSpec>> };
  type OperationSpec = {
    responses: Record<string, { content?: Record<string, { schema: object }> }>;
  };

  // OpenAPI 3.1 schemas are JSON Schema 2020-12. strict: false = ignore OpenAPI-only
  // words like "examples" instead of rejecting them.
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  let spec: Spec;

  beforeAll(async () => {
    // dereference: replaces every $ref with the schema it points to.
    spec = (await SwaggerParser.dereference(OPENAPI_PATH)) as unknown as Spec;
  });

  function expectToMatchSpec(res: Response, method: string, specPath: string): void {
    const documented = spec.paths[specPath]?.[method]?.responses[String(res.status)];
    expect(documented, `${method} ${specPath} -> ${res.status} is not documented`).toBeDefined();

    const validate = ajv.compile(documented!.content!['application/json'].schema);
    validate(res.body);
    expect(validate.errors ?? [], `${method} ${specPath} -> ${res.status}`).toEqual([]);
  }

  it('health', async () => {
    expectToMatchSpec(await request(app).get('/health'), 'get', '/health');
  });

  it('auth', async () => {
    const user = await createStaffUser(db);

    const loggedIn = await request(app).post('/api/auth/login').send(user);
    expectToMatchSpec(loggedIn, 'post', '/api/auth/login');
    expectToMatchSpec(
      await request(app)
        .post('/api/auth/login')
        .send({ ...user, password: 'wrong' }),
      'post',
      '/api/auth/login',
    ); // 401
    expectToMatchSpec(await api.get('/api/auth/me'), 'get', '/api/auth/me');
    expectToMatchSpec(await request(app).get('/api/auth/me'), 'get', '/api/auth/me'); // 401
  });

  it('audit log and staff users', async () => {
    await openAccount(api); // so the log has rows of more than one kind

    expectToMatchSpec(
      await adminApi.get('/api/audit-log').query({ pageSize: 50 }),
      'get',
      '/api/audit-log',
    );
    // A row by the system (the recovery job): its actor is null.
    await db('audit_log').insert({
      actor_id: null,
      action: 'TRANSACTION_TIMED_OUT',
      entity_type: 'TRANSACTION',
      entity_id: randomUUID(),
      details: { referenceNo: 'TRX-20261216-00000001' },
    });
    const systemRows = await adminApi
      .get('/api/audit-log')
      .query({ action: 'TRANSACTION_TIMED_OUT' });
    expect(systemRows.body.data[0].actor).toBeNull();
    expectToMatchSpec(systemRows, 'get', '/api/audit-log');
    expectToMatchSpec(
      await adminApi.get('/api/audit-log').query({ action: 'NOPE' }),
      'get',
      '/api/audit-log',
    ); // 400
    expectToMatchSpec(await api.get('/api/audit-log'), 'get', '/api/audit-log'); // 403
    expectToMatchSpec(await adminApi.get('/api/staff-users'), 'get', '/api/staff-users');
    expectToMatchSpec(await api.get('/api/staff-users'), 'get', '/api/staff-users'); // 403
  });

  it('customers', async () => {
    const email = uniqueEmail();
    const created = await api.post('/api/customers').send({ fullName: 'Docs Test', email });
    const id = created.body.id;

    expectToMatchSpec(created, 'post', '/api/customers');
    expectToMatchSpec(
      await api.post('/api/customers').send({ fullName: 'Again', email }),
      'post',
      '/api/customers',
    ); // 409
    expectToMatchSpec(
      await api.get('/api/customers').query({ pageSize: 2 }),
      'get',
      '/api/customers',
    );
    expectToMatchSpec(await api.get(`/api/customers/${id}`), 'get', '/api/customers/{id}');
    expectToMatchSpec(
      await api.patch(`/api/customers/${id}`).send({ phone: '+90 532 123 45 67' }),
      'patch',
      '/api/customers/{id}',
    );
    expectToMatchSpec(
      await api.get(`/api/customers/${randomUUID()}`),
      'get',
      '/api/customers/{id}',
    ); // 404
    expectToMatchSpec(await request(app).get('/api/customers'), 'get', '/api/customers'); // 401
  });

  it('accounts', async () => {
    const customer = await api
      .post('/api/customers')
      .send({ fullName: 'Docs Test', email: uniqueEmail() });
    const accountsPath = '/api/customers/{customerId}/accounts';

    const created = await api.post(`/api/customers/${customer.body.id}/accounts`).send({});
    const id = created.body.id;

    expectToMatchSpec(created, 'post', accountsPath);
    expectToMatchSpec(
      await api.get(`/api/customers/${customer.body.id}/accounts`),
      'get',
      accountsPath,
    );
    expectToMatchSpec(await api.get(`/api/accounts/${id}`), 'get', '/api/accounts/{id}');
    expectToMatchSpec(
      await adminApi.patch(`/api/accounts/${id}/status`).send({ status: 'PASSIVE' }),
      'patch',
      '/api/accounts/{id}/status',
    );
    expectToMatchSpec(
      await adminApi.patch(`/api/accounts/${id}/status`).send({ status: 'CLOSED' }),
      'patch',
      '/api/accounts/{id}/status',
    ); // 400
    expectToMatchSpec(
      await api.patch(`/api/accounts/${id}/status`).send({ status: 'ACTIVE' }),
      'patch',
      '/api/accounts/{id}/status',
    ); // 403: a teller
  });

  it('transactions, history and reports', async () => {
    const a = (await openAccount(api)).id;
    const b = (await openAccount(api)).id;

    const deposit = await postTransaction(api, 'deposit', { accountId: a, amount: '100' });
    const transfer = await postTransaction(api, 'transfer', {
      sourceAccountId: a,
      targetAccountId: b,
      amount: '30',
      description: 'Rent',
    });
    expectToMatchSpec(deposit, 'post', '/api/transactions/deposit');
    expectToMatchSpec(transfer, 'post', '/api/transactions/transfer');
    expectToMatchSpec(
      await postTransaction(api, 'withdraw', { accountId: a, amount: '1000' }),
      'post',
      '/api/transactions/withdraw',
    ); // 422
    expectToMatchSpec(
      await postTransaction(api, 'withdraw', { accountId: a, amount: '1.234' }),
      'post',
      '/api/transactions/withdraw',
    ); // 400

    const detailPath = '/api/transactions/{referenceNo}';
    expectToMatchSpec(
      await api.get(`/api/transactions/${transfer.body.referenceNo}`),
      'get',
      detailPath,
    );
    expectToMatchSpec(await api.get('/api/transactions/TRX-20200101-99999999'), 'get', detailPath); // 404

    expectToMatchSpec(
      await api.get(`/api/accounts/${a}/transactions`),
      'get',
      '/api/accounts/{id}/transactions',
    );

    expectToMatchSpec(await api.get('/api/reports/summary'), 'get', '/api/reports/summary');
    expectToMatchSpec(
      await api.get('/api/reports/periodic').query({ period: 'week' }),
      'get',
      '/api/reports/periodic',
    );
    expectToMatchSpec(await api.get('/api/reports/status'), 'get', '/api/reports/status');
    expectToMatchSpec(
      await api.get(`/api/reports/accounts/${a}`),
      'get',
      '/api/reports/accounts/{id}',
    );
  });
});
