/**
 * Versioned PostgreSQL migration CLI for enmmoe.
 *
 * Usage:
 *   Validate migration files locally (no DB connection required):
 *     npx tsx db/run-migrations.ts --dry-run
 *
 *   Inspect migration status against DATABASE_URL:
 *     npx tsx db/run-migrations.ts --status
 *
 *   Apply pending migrations transactionally to DATABASE_URL:
 *     npx tsx db/run-migrations.ts
 */
import 'dotenv/config';
import { closeDatabasePool, connectWithRetry, isDatabaseConfigured } from '../server/db.js';
import { getMigrationStatus, loadMigrationFiles, runMigrations } from '../server/pgMigrate.js';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const statusOnly = args.includes('--status');

  if (dryRun) {
    const files = loadMigrationFiles();
    console.log(
      JSON.stringify(
        {
          mode: 'dry_run',
          databaseConnected: false,
          migrations: files.map((f) => ({
            version: f.version,
            filename: f.filename,
            sha256: f.checksum,
            bytes: Buffer.byteLength(f.sql, 'utf8'),
          })),
        },
        null,
        2
      )
    );
    return;
  }

  if (!isDatabaseConfigured()) {
    console.error('[migrate] DATABASE_URL is not configured. Set DATABASE_URL in your environment or pass --dry-run.');
    process.exit(1);
  }

  await connectWithRetry({ maxAttempts: 4 });
  try {
    if (statusOnly) {
      const status = await getMigrationStatus();
      console.log(JSON.stringify({ mode: 'status', databaseConnected: true, migrations: status }, null, 2));
      return;
    }
    const result = await runMigrations();
    console.log(JSON.stringify({ mode: 'applied', databaseConnected: true, ...result }, null, 2));
  } finally {
    await closeDatabasePool();
  }
}

main().catch((err) => {
  console.error('[migrate] Failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
