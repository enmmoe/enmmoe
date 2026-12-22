/**
 * Strictly read-only schema comparison script for enmmoe.
 * Compares tables declared in db/migrations/*.sql against the live public schema
 * and reads schema_migrations ONLY if it already exists.
 * Never creates tables, modifies records, applies migrations, or prints secrets.
 *
 * Usage:
 *   npx tsx db/compare-migrations.ts
 */
import 'dotenv/config';
import { closeDatabasePool, connectWithRetry, dbQuery, isDatabaseConfigured } from '../server/db.js';
import { loadMigrationFiles } from '../server/pgMigrate.js';

function getDeclaredTables(): string[] {
  const files = loadMigrationFiles();
  const names = new Set<string>();
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
  for (const file of files) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(file.sql)) !== null) {
      if (match[1]) names.add(match[1].toLowerCase());
    }
  }
  return Array.from(names).sort();
}

async function main() {
  if (!isDatabaseConfigured()) {
    console.error('[compare-migrations] DATABASE_URL is not configured in this environment.');
    process.exit(1);
  }

  const migrationFiles = loadMigrationFiles();
  const declaredTables = getDeclaredTables();

  await connectWithRetry({ maxAttempts: 4 });
  try {
    const tablesRes = await dbQuery<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
       ORDER BY table_name ASC`
    );
    const existingTables = tablesRes.rows.map((r) => r.table_name);
    const existingSet = new Set(existingTables);
    const missingTables = declaredTables.filter((name) => !existingSet.has(name));

    const appliedMap = new Map<string, { checksum: string; appliedAt: string }>();
    if (existingSet.has('schema_migrations')) {
      const migRes = await dbQuery<{ version: string; checksum: string; applied_at: Date }>(
        'SELECT version, checksum, applied_at FROM schema_migrations ORDER BY version ASC'
      );
      for (const row of migRes.rows) {
        appliedMap.set(row.version, {
          checksum: row.checksum,
          appliedAt: row.applied_at instanceof Date ? row.applied_at.toISOString() : String(row.applied_at),
        });
      }
    }

    const migrations = migrationFiles.map((f) => {
      const row = appliedMap.get(f.version);
      return {
        version: f.version,
        applied: Boolean(row),
        ...(row ? { checksumMatch: row.checksum === f.checksum, appliedAt: row.appliedAt } : {}),
      };
    });

    console.log(
      JSON.stringify(
        {
          readOnly: true,
          existingCount: existingTables.length,
          existingPublicTables: existingTables,
          expectedCount: declaredTables.length,
          missingCount: missingTables.length,
          missingTables,
          migrations,
        },
        null,
        2
      )
    );
  } finally {
    await closeDatabasePool();
  }
}

main().catch((err) => {
  console.error('[compare-migrations] Failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
