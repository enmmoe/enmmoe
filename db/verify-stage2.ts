/**
 * Stage 2 Live PostgreSQL Verification Script (Safe, Non-Destructive)
 *
 * Modes:
 *   Strictly read-only check (default — NEVER creates or alters tables or rows):
 *     npx tsx db/verify-stage2.ts
 *     npx tsx db/verify-stage2.ts --read-only
 *
 *   Apply pending versioned migrations, then verify checksums & row counts:
 *     npx tsx db/verify-stage2.ts --apply-migrations
 *
 * Never prints DATABASE_URL credentials or modifies .data/social-db.json.
 */
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  checkDatabaseHealth,
  closeDatabasePool,
  connectWithRetry,
  dbQuery,
  isDatabaseConfigured,
} from '../server/db.js';
import { getMigrationStatus, loadMigrationFiles, runMigrations } from '../server/pgMigrate.js';

const SOURCE_FILE = path.resolve(process.cwd(), '.data/social-db.json');

const COUNT_TABLES = [
  'users',
  'user_auth_credentials',
  'user_privacy',
  'user_relationships',
  'reading_streaks',
  'conversations',
  'conversation_members',
  'chat_streaks',
  'chat_pets',
  'conversation_companions',
  'messages',
  'message_reactions',
  'reports',
  'profile_views',
  'daily_rewards',
  'store_hearts',
  'telegram_verifications',
] as const;

async function main() {
  const applyMigrations = process.argv.includes('--apply-migrations');

  if (!isDatabaseConfigured()) {
    console.error(
      '[verify-stage2] DATABASE_URL is not exposed in this environment. Add DATABASE_URL to your local git-ignored .env (or pass it in your shell) and re-run.'
    );
    process.exit(1);
  }

  const sourceChecksumBefore = fs.existsSync(SOURCE_FILE)
    ? crypto.createHash('sha256').update(fs.readFileSync(SOURCE_FILE, 'utf8')).digest('hex')
    : null;

  let hostInfo = 'unknown';
  let isPooled = false;
  try {
    const parsed = new URL(process.env.DATABASE_URL!.trim());
    hostInfo = `${parsed.protocol}//${parsed.hostname}${parsed.pathname}`;
    isPooled = parsed.hostname.includes('-pooler');
  } catch {
    hostInfo = 'invalid-url-format';
  }

  await connectWithRetry({ maxAttempts: 4 });
  try {
    const health = await checkDatabaseHealth();
    const versionRes = await dbQuery<{ version: string }>('SELECT version() AS version');
    const existingTablesRes = await dbQuery<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
       ORDER BY table_name ASC`
    );
    const existingTables = new Set(existingTablesRes.rows.map((r) => r.table_name));

    let migrationsAppliedNow: string[] = [];
    let migrationsSkipped: string[] = [];
    let migrationStatus: Array<{
      version: string;
      checksum: string;
      applied: boolean;
      appliedAt?: string;
      checksumMatch?: boolean;
    }> = [];

    if (applyMigrations) {
      const migrationApply = await runMigrations();
      migrationsAppliedNow = migrationApply.applied;
      migrationsSkipped = migrationApply.skipped;
      migrationStatus = await getMigrationStatus();
    } else if (existingTables.has('schema_migrations')) {
      migrationStatus = await getMigrationStatus();
    } else {
      migrationStatus = loadMigrationFiles().map((f) => ({
        version: f.version,
        checksum: f.checksum,
        applied: false,
      }));
    }

    const rowCounts: Record<string, number | null> = {};
    for (const table of COUNT_TABLES) {
      if (!existingTables.has(table)) {
        rowCounts[table] = null;
        continue;
      }
      const res = await dbQuery<{ count: string }>(`SELECT COUNT(*)::text AS count FROM ${table}`);
      rowCounts[table] = Number(res.rows[0]?.count || 0);
    }

    const sourceChecksumAfter = fs.existsSync(SOURCE_FILE)
      ? crypto.createHash('sha256').update(fs.readFileSync(SOURCE_FILE, 'utf8')).digest('hex')
      : null;

    const allMigrationsOk = migrationStatus.every((m) => m.applied && m.checksumMatch === true);
    const sourceUnchanged = sourceChecksumBefore === sourceChecksumAfter;

    console.log(
      JSON.stringify(
        {
          stage: applyMigrations ? 'stage2_live_verification_applied' : 'stage2_live_verification_read_only',
          databaseConnected: health.ok,
          target: hostInfo,
          isPooled,
          latencyMs: health.latencyMs,
          postgresVersion: versionRes.rows[0]?.version || 'unknown',
          existingPublicTables: Array.from(existingTables),
          migrationsAppliedNow,
          migrationsSkippedAlreadyApplied: migrationsSkipped,
          migrationStatus,
          allMigrationsVerified: allMigrationsOk,
          rowCounts,
          sourceJsonUnchanged: sourceUnchanged,
          sourceJsonSha256: sourceChecksumAfter,
        },
        null,
        2
      )
    );

    if (!health.ok || (applyMigrations && !allMigrationsOk) || !sourceUnchanged) {
      process.exitCode = 1;
    }
  } finally {
    await closeDatabasePool();
  }
}

main().catch((err) => {
  console.error('[verify-stage2] Failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
