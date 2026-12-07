import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE customers (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      full_name   TEXT NOT NULL,
      email       TEXT NOT NULL,
      phone       TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

      CONSTRAINT customers_full_name_not_blank CHECK (length(trim(full_name)) > 0)
    );

    -- Unique on lower(email): "Ali@Mail.com" and "ali@mail.com" are the same customer.
    CREATE UNIQUE INDEX customers_email_unique ON customers (lower(email));
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`DROP TABLE customers;`);
}
