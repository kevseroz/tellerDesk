import fs from 'node:fs';
import path from 'node:path';
import type { Knex } from 'knex';

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

// In development the migrations are .ts files (run with tsx).
// In Docker they are compiled .js files in dist/.
// Knex saves each migration's name in the knex_migrations table, and by default
// the name includes the extension. Then the same migration would be called
// "x.ts" in one place and "x.js" in the other, and Knex would think the folder is broken.
// This source saves the name WITHOUT the extension, so both work on the same database.
export class MigrationSource implements Knex.MigrationSource<string> {
  async getMigrations(): Promise<string[]> {
    const files = await fs.promises.readdir(MIGRATIONS_DIR);
    const migrations = files.filter((file) => /\.(ts|js)$/.test(file) && !file.endsWith('.d.ts'));
    // File names start with a timestamp, so sorting by name = running them in order.
    return migrations.sort();
  }

  getMigrationName(file: string): string {
    return path.parse(file).name;
  }

  async getMigration(file: string): Promise<Knex.Migration> {
    return import(path.join(MIGRATIONS_DIR, file));
  }
}
