import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestApp, uniqueEmail } from './helpers';

const { db, api } = createTestApp();

afterAll(async () => {
  await db.destroy();
});

async function createCustomer(fields: Record<string, unknown> = {}) {
  const res = await api
    .post('/api/customers')
    .send({ fullName: 'Ayşe Yılmaz', email: uniqueEmail(), ...fields });

  expect(res.status).toBe(201);
  return res.body;
}

describe('POST /api/customers', () => {
  it('creates a customer and cleans up the input', async () => {
    const local = randomUUID();
    const res = await api.post('/api/customers').send({
      fullName: '  Ayşe Yılmaz ',
      email: `  ${local}@Mail.COM `,
      phone: '+90 532 123 45 67',
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      fullName: 'Ayşe Yılmaz',
      email: `${local}@mail.com`,
      phone: '+90 532 123 45 67',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(res.headers.location).toBe(`/api/customers/${res.body.id}`);
  });

  it('returns 400 and lists every invalid field', async () => {
    const res = await api.post('/api/customers').send({ fullName: '', email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const fields = res.body.error.details.map((issue: { path: string }) => issue.path);
    expect(fields).toEqual(['fullName', 'email']);
  });

  it('returns 409 when the email is already used (in any letter case)', async () => {
    const customer = await createCustomer();

    const res = await api
      .post('/api/customers')
      .send({ fullName: 'Someone Else', email: customer.email.toUpperCase() });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });
});

describe('GET /api/customers/:id', () => {
  it('returns the customer', async () => {
    const customer = await createCustomer();

    const res = await api.get(`/api/customers/${customer.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(customer);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await api.get(`/api/customers/${randomUUID()}`);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Customer not found');
  });

  it('returns 400 for an id that is not a UUID', async () => {
    const res = await api.get('/api/customers/123');

    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/customers/:id', () => {
  it('changes only the fields that are sent', async () => {
    const customer = await createCustomer({ phone: '+90 555 000 00 00' });

    const res = await api.patch(`/api/customers/${customer.id}`).send({ fullName: 'Ayşe Kaya' });

    expect(res.status).toBe(200);
    expect(res.body.fullName).toBe('Ayşe Kaya');
    expect(res.body.email).toBe(customer.email);
    expect(res.body.phone).toBe('+90 555 000 00 00');
  });

  it('removes the phone when it is set to null', async () => {
    const customer = await createCustomer({ phone: '+90 555 000 00 00' });

    const res = await api.patch(`/api/customers/${customer.id}`).send({ phone: null });

    expect(res.status).toBe(200);
    expect(res.body.phone).toBeNull();
  });

  it('returns 400 when no field is sent', async () => {
    const customer = await createCustomer();

    const res = await api.patch(`/api/customers/${customer.id}`).send({});

    expect(res.status).toBe(400);
  });

  it("returns 409 when changing to another customer's email", async () => {
    const first = await createCustomer();
    const second = await createCustomer();

    const res = await api.patch(`/api/customers/${second.id}`).send({ email: first.email });

    expect(res.status).toBe(409);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await api.patch(`/api/customers/${randomUUID()}`).send({ fullName: 'Nobody' });

    expect(res.status).toBe(404);
  });
});

describe('GET /api/customers', () => {
  it('searches and paginates, newest first', async () => {
    const marker = randomUUID().slice(0, 8);
    await createCustomer({ fullName: `Search ${marker} 1` });
    await createCustomer({ fullName: `Search ${marker} 2` });
    await createCustomer({ fullName: `Search ${marker} 3` });

    const firstPage = await api.get('/api/customers').query({ search: marker, pageSize: 2 });

    expect(firstPage.status).toBe(200);
    expect(firstPage.body.pagination).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(firstPage.body.data.map((c: { fullName: string }) => c.fullName)).toEqual([
      `Search ${marker} 3`,
      `Search ${marker} 2`,
    ]);

    const secondPage = await api
      .get('/api/customers')
      .query({ search: marker, pageSize: 2, page: 2 });

    expect(secondPage.body.data.map((c: { fullName: string }) => c.fullName)).toEqual([
      `Search ${marker} 1`,
    ]);
  });

  it('also searches by email', async () => {
    const customer = await createCustomer();
    const emailPart = customer.email.slice(0, 13);

    const res = await api.get('/api/customers').query({ search: emailPart });

    expect(res.body.data.map((c: { id: string }) => c.id)).toEqual([customer.id]);
  });

  it('treats "%" in the search as a normal character, not a wildcard', async () => {
    await createCustomer({ fullName: 'Discount 100% Club' });

    const res = await api.get('/api/customers').query({ search: '%' });

    // Without escaping, "%%%" would match every customer.
    expect(res.body.pagination.total).toBeGreaterThan(0);
    for (const customer of res.body.data) {
      expect(customer.fullName).toContain('%');
    }
  });

  it('returns 400 when pageSize is over 100', async () => {
    const res = await api.get('/api/customers').query({ pageSize: 101 });

    expect(res.status).toBe(400);
  });
});
