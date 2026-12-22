/**
 * Strictly read-only, phone-friendly schema comparison script for enmmoe.
 * Compares live public tables, columns, constraints, and indexes against
 * db/migrations/*.sql and prints an 8-line summary only.
 * Never creates tables, modifies records, applies migrations, or prints secrets.
 *
 * Usage:
 *   npx tsx db/compare-migrations.ts
 */
import 'dotenv/config';
import { closeDatabasePool, connectWithRetry, dbQuery, isDatabaseConfigured } from '../server/db.js';
import { loadMigrationFiles } from '../server/pgMigrate.js';

interface DeclaredSchema {
  tables: string[];
  columnsByTable: Map<string, Map<string, string>>;
  constraintsByTable: Map<string, Set<string>>;
  indexesByTable: Map<string, Set<string>>;
}

function normalizeSqlType(raw: string): string {
  const t = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (t.startsWith('text')) return 'text';
  if (t.startsWith('boolean')) return 'boolean';
  if (t.startsWith('bigint')) return 'bigint';
  if (t.startsWith('bigserial')) return 'bigint';
  if (t.startsWith('integer') || t === 'int') return 'integer';
  if (t.startsWith('numeric')) return 'numeric';
  if (t.startsWith('timestamptz') || t.startsWith('timestamp with time zone')) return 'timestamptz';
  if (t.startsWith('date')) return 'date';
  if (t.startsWith('jsonb')) return 'jsonb';
  if (t.includes('[]')) return 'array';
  return t.split(' ')[0] || t;
}

function normalizePgType(dataType: string, udtName: string): string {
  const dt = dataType.toLowerCase();
  if (dt === 'array' || udtName.startsWith('_')) return 'array';
  if (dt === 'timestamp with time zone') return 'timestamptz';
  if (dt === 'character varying') return 'text';
  return dt;
}

function parseDeclaredSchema(): DeclaredSchema {
  const files = loadMigrationFiles();
  const tables = new Set<string>();
  const columnsByTable = new Map<string, Map<string, string>>();
  const constraintsByTable = new Map<string, Set<string>>();
  const indexesByTable = new Map<string, Set<string>>();

  const ensureTable = (table: string) => {
    tables.add(table);
    if (!columnsByTable.has(table)) columnsByTable.set(table, new Map());
    if (!constraintsByTable.has(table)) constraintsByTable.set(table, new Set());
    if (!indexesByTable.has(table)) indexesByTable.set(table, new Set());
  };

  for (const file of files) {
    // Strip single-line comments
    const cleanSql = file.sql.replace(/--[^\n]*/g, '');

    // CREATE TABLE blocks
    const createTableRe =
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(([\s\S]*?)\);/gi;
    let m: RegExpExecArray | null;
    while ((m = createTableRe.exec(cleanSql)) !== null) {
      const table = m[1].toLowerCase();
      ensureTable(table);
      const body = m[2];
      for (const rawLine of body.split(/,\s*\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        if (/^(PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY|CONSTRAINT)\b/i.test(line)) {
          const named = /^CONSTRAINT\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?/i.exec(line);
          if (named) constraintsByTable.get(table)!.add(named[1].toLowerCase());
          continue;
        }
        const colMatch = /^"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+([A-Za-z0-9_]+(?:\s*\([^)]*\))?(?:\[\])?)/.exec(line);
        if (colMatch) {
          columnsByTable.get(table)!.set(colMatch[1].toLowerCase(), normalizeSqlType(colMatch[2]));
        }
      }
    }

    // ALTER TABLE ADD COLUMN / ADD CONSTRAINT
    const addColRe =
      /ALTER\s+TABLE\s+(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+([A-Za-z0-9_]+(?:\s*\([^)]*\))?(?:\[\])?)/gi;
    while ((m = addColRe.exec(cleanSql)) !== null) {
      const table = m[1].toLowerCase();
      ensureTable(table);
      columnsByTable.get(table)!.set(m[2].toLowerCase(), normalizeSqlType(m[3]));
    }

    const addConRe =
      /ALTER\s+TABLE\s+(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ADD\s+CONSTRAINT\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
    while ((m = addConRe.exec(cleanSql)) !== null) {
      const table = m[1].toLowerCase();
      ensureTable(table);
      constraintsByTable.get(table)!.add(m[2].toLowerCase());
    }

    // CREATE [UNIQUE] INDEX
    const idxRe =
      /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ON\s+(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
    while ((m = idxRe.exec(cleanSql)) !== null) {
      const table = m[2].toLowerCase();
      ensureTable(table);
      indexesByTable.get(table)!.add(m[1].toLowerCase());
    }
  }

  return {
    tables: Array.from(tables).sort(),
    columnsByTable,
    constraintsByTable,
    indexesByTable,
  };
}

function formatList(items: string[], max = 26): string {
  if (items.length === 0) return 'none';
  if (items.length <= max) return items.join(', ');
  return `${items.slice(0, max).join(', ')} (+${items.length - max} more)`;
}

async function main() {
  if (!isDatabaseConfigured()) {
    console.log('1. Connection: FAILED (DATABASE_URL not set)');
    process.exit(1);
  }

  const migrationFiles = loadMigrationFiles();
  const declared = parseDeclaredSchema();

  try {
    await connectWithRetry({ maxAttempts: 4 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'connection error';
    console.log(`1. Connection: FAILED (${msg})`);
    process.exit(1);
  }

  try {
    const tablesRes = await dbQuery<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name ASC`
    );
    const existingTables = tablesRes.rows.map((r) => r.table_name);
    const existingSet = new Set(existingTables);
    const missingTables = declared.tables.filter((t) => !existingSet.has(t));
    const overlapping = declared.tables.filter((t) => existingSet.has(t));

    const colConflicts: string[] = [];
    const conConflicts: string[] = [];
    const idxConflicts: string[] = [];

    const appliedMap = new Map<string, string>();
    if (existingSet.has('schema_migrations')) {
      const migRes = await dbQuery<{ version: string; checksum: string }>(
        'SELECT version, checksum FROM schema_migrations ORDER BY version ASC'
      );
      for (const row of migRes.rows) appliedMap.set(row.version, row.checksum);
    }
    const allAppliedCleanly =
      migrationFiles.length > 0 && migrationFiles.every((f) => appliedMap.get(f.version) === f.checksum);

    for (const table of overlapping) {
      const [colsRes, consRes, idxRes] = await Promise.all([
        dbQuery<{ column_name: string; data_type: string; udt_name: string }>(
          `SELECT column_name, data_type, udt_name
           FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = $1`,
          [table]
        ),
        dbQuery<{ conname: string; contype: string }>(
          `SELECT c.conname, c.contype
           FROM pg_constraint c
           JOIN pg_class t ON t.oid = c.conrelid
           JOIN pg_namespace n ON n.oid = t.relnamespace
           WHERE n.nspname = 'public' AND t.relname = $1`,
          [table]
        ),
        dbQuery<{ indexname: string }>(
          `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = $1`,
          [table]
        ),
      ]);

      const expectedCols = declared.columnsByTable.get(table) || new Map();
      for (const row of colsRes.rows) {
        const colName = row.column_name.toLowerCase();
        const expectedType = expectedCols.get(colName);
        if (!expectedType) continue;
        const actualType = normalizePgType(row.data_type, row.udt_name);
        if (actualType !== expectedType) {
          colConflicts.push(`${table}.${colName}(${actualType}!=${expectedType})`);
        }
      }

      if (!allAppliedCleanly) {
        const liveCons = new Set(consRes.rows.map((r) => r.conname.toLowerCase()));
        for (const conName of declared.constraintsByTable.get(table) || []) {
          if (liveCons.has(conName)) {
            conConflicts.push(`${table}.${conName}`);
          }
        }

        const liveIdxs = new Set(idxRes.rows.map((r) => r.indexname.toLowerCase()));
        for (const idxName of declared.indexesByTable.get(table) || []) {
          if (liveIdxs.has(idxName)) {
            idxConflicts.push(`${table}.${idxName}`);
          }
        }
      }
    }

    const migStatus = migrationFiles
      .map((f) => {
        const recorded = appliedMap.get(f.version);
        if (!recorded) return `${f.version.slice(0, 3)}: pending`;
        return `${f.version.slice(0, 3)}: ${recorded === f.checksum ? 'applied' : 'checksum-mismatch'}`;
      })
      .join(', ');

    const hasMismatch = migStatus.includes('checksum-mismatch');
    const hasConflicts = colConflicts.length > 0 || conConflicts.length > 0 || idxConflicts.length > 0 || hasMismatch;

    console.log('1. Connection: SUCCESS');
    console.log(`2. Existing tables: ${existingTables.length} (${formatList(existingTables)})`);
    console.log(`3. Missing tables: ${missingTables.length} (${formatList(missingTables)})`);
    console.log(`4. Column conflicts: ${colConflicts.length} (${formatList(colConflicts, 8)})`);
    console.log(`5. Constraint conflicts: ${conConflicts.length} (${formatList(conConflicts, 8)})`);
    console.log(`6. Index conflicts: ${idxConflicts.length} (${formatList(idxConflicts, 8)})`);
    console.log(`7. Migrations: ${migStatus}`);
    console.log(`8. Result: ${hasConflicts ? 'CONFLICTS FOUND' : 'SAFE TO REVIEW'}`);
  } finally {
    await closeDatabasePool();
  }
}

main().catch((err) => {
  console.log(`1. Connection: FAILED (${err instanceof Error ? err.message : String(err)})`);
  process.exit(1);
});
