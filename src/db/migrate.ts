import { config } from '../config';
import { createDb } from './knex';

// Usage:
//   npm run db:migrate    -> runs all new migrations
//   npm run db:rollback   -> undoes the last batch of migrations
async function main() {
  const command = process.argv[2];
  const db = createDb(config.databaseUrl);

  try {
    if (command === 'latest') {
      const [batch, names] = await db.migrate.latest();
      console.log(names.length ? `Batch ${batch}: ran ${names.join(', ')}` : 'Already up to date');
    } else if (command === 'rollback') {
      const [batch, names] = await db.migrate.rollback();
      console.log(
        names.length ? `Batch ${batch}: rolled back ${names.join(', ')}` : 'Nothing to roll back',
      );
    } else {
      throw new Error(`Unknown command "${command}". Use "latest" or "rollback".`);
    }
  } finally {
    await db.destroy(); // close the connection pool, otherwise the process never exits
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
