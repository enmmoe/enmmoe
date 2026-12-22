import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type pg from 'pg';
import { getDatabasePool, withTransaction } from './db.js';
import { logEvent } from './infra.js';

export interface MigrationFile {
  version: string;
  filename: string;
  fullPath: string;
  checksum: string;
  sql: string;
}

export interface MigrationStatusRow {
  version: string;
  checksum: string;
  applied: boolean;
  appliedAt?: string;
  checksumMatch?: boolean;
}

export interface MigrationRunResult {
  applied: string[];
  skipped: string[];
  dryRun: boolean;
  totalFiles: number;
}

export const DEFAULT_MIGRATIONS_DIR = path.resolve(process.cwd(), 'db/migrations');

export function loadMigrationFiles(migrationsDir: string = DEFAULT_MIGRATIONS_DIR): MigrationFile[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }
  const files = fs
    .readdirSync(migrationsDir)
    .filter((name) => /^\d+_.*\.sql$/i.test(name))
    .sort((a, b) => a.localeCompare(b));

  return files.map((filename) => {
    const fullPath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    const version = filename.replace(/\.sql$/i, '');
    return { version, filename, fullPath, checksum, sql };
  });
}

async function ensureMigrationsTable(pool: pg.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      checksum   TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export async function getMigrationStatus(
  options: { migrationsDir?: string; pool?: pg.Pool } = {}
): Promise<MigrationStatusRow[]> {
  const files = loadMigrationFiles(options.migrationsDir);
  const pool = options.pool || getDatabasePool();
  await ensureMigrationsTable(pool);

  const res = await pool.query<{ version: string; checksum: string; applied_at: Date }>(
    'SELECT version, checksum, applied_at FROM schema_migrations ORDER BY version ASC'
  );
  const appliedMap = new Map(res.rows.map((row) => [row.version, row]));

  return files.map((file) => {
    const existing = appliedMap.get(file.version);
    if (!existing) {
      return {
        version: file.version,
        checksum: file.checksum,
        applied: false,
      };
    }
    return {
      version: file.version,
      checksum: file.checksum,
      applied: true,
      appliedAt: existing.applied_at instanceof Date ? existing.applied_at.toISOString() : String(existing.applied_at),
      checksumMatch: existing.checksum === file.checksum,
    };
  });
}

export async function runMigrations(
  options: { migrationsDir?: string; dryRun?: boolean; pool?: pg.Pool } = {}
): Promise<MigrationRunResult> {
  const files = loadMigrationFiles(options.migrationsDir);
  const dryRun = Boolean(options.dryRun);

  if (dryRun) {
    return {
      applied: [],
      skipped: files.map((f) => f.version),
      dryRun: true,
      totalFiles: files.length,
    };
  }

  const pool = options.pool || getDatabasePool();
  await ensureMigrationsTable(pool);

  const appliedRes = await pool.query<{ version: string; checksum: string }>(
    'SELECT version, checksum FROM schema_migrations'
  );
  const appliedMap = new Map(appliedRes.rows.map((r) => [r.version, r.checksum]));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    const existingChecksum = appliedMap.get(file.version);
    if (existingChecksum) {
      if (existingChecksum !== file.checksum) {
        throw new Error(
          `Migration checksum mismatch for ${file.version}. Applied migrations must not be edited; add a new migration file instead.`
        );
      }
      skipped.push(file.version);
      continue;
    }

    await withTransaction(async (client) => {
      await client.query(file.sql);
      await client.query(
        'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)',
        [file.version, file.checksum]
      );
    }, pool);

    applied.push(file.version);
    logEvent('info', 'postgres_migration_applied', { version: file.version });
  }

  return {
    applied,
    skipped,
    dryRun: false,
    totalFiles: files.length,
  };
}
