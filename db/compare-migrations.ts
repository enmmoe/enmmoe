/**
 * Strictly read-only, phone-friendly schema & pre-migration safety script for enmmoe.
 * Compares live public tables, columns, defaults, NOT NULL, FK targets,
 * constraints, indexes, duplicate usernames/emails, and messages.status
 * against db/migrations/*.sql and prints a concise report that fits on one phone screen.
 *
 * Never creates tables, modifies records, applies migrations, or prints PII/secrets.
 *
 * Usage:
 *   npx tsx db/compare-migrations.ts
 */
import 'dotenv/config';
import { closeDatabasePool, connectWithRetry, dbQuery, isDatabaseConfigured } from '../server/db.js';
import { loadMigrationFiles } from '../server/pgMigrate.js';

interface DeclaredColumn {
  type: string;
  notNull: boolean;
  defaultNorm: string | null;
  fkTarget: string | null;
}

interface DeclaredSchema {
  tables: string[];
  columnsByTable: Map<string, Map<string, DeclaredColumn>>;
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

function normalizeDefaultExpr(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let v = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (v.startsWith('nextval(')) return 'serial';
  if (v === 'now()') return 'now()';
  if (v === 'true' || v === 'false') return v;
  v = v.replace(/::(text|character varying)\b/g, '');
  if (v === "'{}'::text[]" || v === 'array[]::text[]' || v === 'array[]') return 'array[]';
  const braceArr = /^'\{([^}]*)\}'(?:::text\[\])?$/.exec(v);
  if (braceArr) {
    const inner = braceArr[1]
      .split(',')
      .map((s) => s.trim().replace(/^"(.*)"$/, "'$1'"))
      .filter(Boolean)
      .join(',');
    return `array[${inner}]`;
  }
  v = v.replace(/::text\[\]/g, '');
  if (v.startsWith('array[')) return v.replace(/\s+/g, '');
  if (v.endsWith('::jsonb')) return v.replace(/\s+/g, '');
  return v;
}

function extractDeclaredDefault(line: string, sqlTypeRaw: string): string | null {
  if (/\bbigserial\b/i.test(sqlTypeRaw)) return 'serial';
  const defMatch = /\bDEFAULT\s+(.+?)(?=\s+(?:NOT\s+NULL|NULL|PRIMARY\s+KEY|UNIQUE|CHECK|REFERENCES)\b|$)/i.exec(line);
  if (!defMatch) return null;
  return normalizeDefaultExpr(defMatch[1]);
}

function parseDeclaredSchema(): DeclaredSchema {
  const files = loadMigrationFiles();
  const tables = new Set<string>();
  const columnsByTable = new Map<string, Map<string, DeclaredColumn>>();
  const constraintsByTable = new Map<string, Set<string>>();
  const indexesByTable = new Map<string, Set<string>>();

  const ensureTable = (table: string) => {
    tables.add(table);
    if (!columnsByTable.has(table)) columnsByTable.set(table, new Map());
    if (!constraintsByTable.has(table)) constraintsByTable.set(table, new Set());
    if (!indexesByTable.has(table)) indexesByTable.set(table, new Set());
  };

  for (const file of files) {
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
          const colName = colMatch[1].toLowerCase();
          const sqlTypeRaw = colMatch[2];
          const refMatch = /\bREFERENCES\s+(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(\s*"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\)/i.exec(
            line
          );
          columnsByTable.get(table)!.set(colName, {
            type: normalizeSqlType(sqlTypeRaw),
            notNull: /\bNOT\s+NULL\b/i.test(line) || /\bPRIMARY\s+KEY\b/i.test(line),
            defaultNorm: extractDeclaredDefault(line, sqlTypeRaw),
            fkTarget: refMatch ? `${refMatch[1].toLowerCase()}(${refMatch[2].toLowerCase()})` : null,
          });
        }
      }
    }

    // ALTER TABLE ADD COLUMN
    const addColRe =
      /ALTER\s+TABLE\s+(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+([A-Za-z0-9_]+(?:\s*\([^)]*\))?(?:\[\])?)([^;]*);/gi;
    while ((m = addColRe.exec(cleanSql)) !== null) {
      const table = m[1].toLowerCase();
      const colName = m[2].toLowerCase();
      const sqlTypeRaw = m[3];
      const rest = m[4] || '';
      ensureTable(table);
      const refMatch = /\bREFERENCES\s+(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(\s*"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\)/i.exec(
        rest
      );
      columnsByTable.get(table)!.set(colName, {
        type: normalizeSqlType(sqlTypeRaw),
        notNull: /\bNOT\s+NULL\b/i.test(rest),
        defaultNorm: extractDeclaredDefault(rest, sqlTypeRaw),
        fkTarget: refMatch ? `${refMatch[1].toLowerCase()}(${refMatch[2].toLowerCase()})` : null,
      });
    }

    // ALTER TABLE ALTER COLUMN ... DROP NOT NULL
    const dropNotNullRe =
      /ALTER\s+TABLE\s+(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ALTER\s+COLUMN\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+DROP\s+NOT\s+NULL/gi;
    while ((m = dropNotNullRe.exec(cleanSql)) !== null) {
      const col = columnsByTable.get(m[1].toLowerCase())?.get(m[2].toLowerCase());
      if (col) col.notNull = false;
    }

    // ALTER TABLE ADD CONSTRAINT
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

function formatList(items: string[], max = 12): string {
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
    const schemaDiffs: string[] = [];
    const conConflicts: string[] = [];
    const idxConflicts: string[] = [];
    const liveColumnsByTable = new Map<string, Set<string>>();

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
      const [colsRes, fksRes, consRes, idxRes] = await Promise.all([
        dbQuery<{
          column_name: string;
          data_type: string;
          udt_name: string;
          is_nullable: string;
          column_default: string | null;
        }>(
          `SELECT column_name, data_type, udt_name, is_nullable, column_default
           FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = $1`,
          [table]
        ),
        dbQuery<{ column_name: string; foreign_table: string; foreign_column: string }>(
          `SELECT a.attname AS column_name, ft.relname AS foreign_table, fa.attname AS foreign_column
           FROM pg_constraint c
           JOIN pg_class t ON t.oid = c.conrelid
           JOIN pg_namespace n ON n.oid = t.relnamespace
           JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(c.conkey)
           JOIN pg_class ft ON ft.oid = c.confrelid
           JOIN pg_attribute fa ON fa.attrelid = ft.oid AND fa.attnum = ANY(c.confkey)
           WHERE n.nspname = 'public' AND t.relname = $1 AND c.contype = 'f'`,
          [table]
        ),
        dbQuery<{ conname: string }>(
          `SELECT c.conname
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

      const liveFks = new Map<string, string>();
      for (const fk of fksRes.rows) {
        liveFks.set(fk.column_name.toLowerCase(), `${fk.foreign_table.toLowerCase()}(${fk.foreign_column.toLowerCase()})`);
      }

      const liveColSet = new Set(colsRes.rows.map((r) => r.column_name.toLowerCase()));
      liveColumnsByTable.set(table, liveColSet);

      const expectedCols = declared.columnsByTable.get(table) || new Map<string, DeclaredColumn>();
      for (const row of colsRes.rows) {
        const colName = row.column_name.toLowerCase();
        const expected = expectedCols.get(colName);
        if (!expected) continue;

        const actualType = normalizePgType(row.data_type, row.udt_name);
        if (actualType !== expected.type) {
          colConflicts.push(`${table}.${colName}(${actualType}!=${expected.type})`);
        }

        const actualNotNull = row.is_nullable === 'NO';
        if (actualNotNull !== expected.notNull) {
          schemaDiffs.push(`${table}.${colName}:nullable(${actualNotNull ? 'NOT NULL' : 'NULL'}!=${expected.notNull ? 'NOT NULL' : 'NULL'})`);
        }

        const actualDefault = normalizeDefaultExpr(row.column_default);
        if (actualDefault !== expected.defaultNorm) {
          schemaDiffs.push(`${table}.${colName}:default(${actualDefault ?? 'none'}!=${expected.defaultNorm ?? 'none'})`);
        }

        const actualFk = liveFks.get(colName) ?? null;
        if (actualFk !== expected.fkTarget) {
          schemaDiffs.push(`${table}.${colName}:fk(${actualFk ?? 'none'}!=${expected.fkTarget ?? 'none'})`);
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

    // Read-only data compatibility checks
    let dupUsernames = 0;
    if (liveColumnsByTable.get('users')?.has('username')) {
      const res = await dbQuery<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM (
           SELECT LOWER(username) FROM users GROUP BY LOWER(username) HAVING COUNT(*) > 1
         ) d`
      );
      dupUsernames = res.rows[0]?.cnt ?? 0;
    }

    let dupEmails = 0;
    if (liveColumnsByTable.get('user_auth_credentials')?.has('email')) {
      const res = await dbQuery<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM (
           SELECT LOWER(email) FROM user_auth_credentials WHERE email IS NOT NULL GROUP BY LOWER(email) HAVING COUNT(*) > 1
         ) d`
      );
      dupEmails = res.rows[0]?.cnt ?? 0;
    }

    const badStatuses: string[] = [];
    if (liveColumnsByTable.get('messages')?.has('status')) {
      const res = await dbQuery<{ status: string | null; cnt: number }>(
        `SELECT status, COUNT(*)::int AS cnt
         FROM messages
         WHERE status IS NULL OR status NOT IN ('sending', 'sent', 'delivered', 'read', 'failed')
         GROUP BY status`
      );
      for (const row of res.rows) {
        badStatuses.push(`${row.status ?? 'NULL'}(${row.cnt})`);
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
    const hasDataConflicts = dupUsernames > 0 || dupEmails > 0 || badStatuses.length > 0;
    const hasConflicts =
      colConflicts.length > 0 ||
      schemaDiffs.length > 0 ||
      conConflicts.length > 0 ||
      idxConflicts.length > 0 ||
      hasDataConflicts ||
      hasMismatch;

    console.log('1. Connection: SUCCESS');
    console.log(`2. Existing tables: ${existingTables.length} (${formatList(existingTables)})`);
    console.log(`3. Missing tables: ${missingTables.length} (${formatList(missingTables)})`);
    console.log(`4. Column type conflicts: ${colConflicts.length} (${formatList(colConflicts, 6)})`);
    console.log(`5. Defaults/NOT NULL/FK diffs: ${schemaDiffs.length} (${formatList(schemaDiffs, 6)})`);
    console.log(`6. Constraint/Index conflicts: ${conConflicts.length}/${idxConflicts.length} (${formatList([...conConflicts, ...idxConflicts], 6)})`);
    console.log(`7. Data checks: dupUsernames=${dupUsernames}, dupEmails=${dupEmails}, badMsgStatus=${formatList(badStatuses, 6)}`);
    console.log(`8. Migrations: ${migStatus}`);
    console.log(`9. Result: ${hasConflicts ? 'CONFLICTS FOUND' : 'SAFE TO REVIEW'}`);
  } finally {
    await closeDatabasePool();
  }
}

main().catch((err) => {
  console.log(`1. Connection: FAILED (${err instanceof Error ? err.message : String(err)})`);
  process.exit(1);
});
