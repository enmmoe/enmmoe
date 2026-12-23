import 'dotenv/config';
import pg from 'pg';
import { logEvent } from './infra.js';

const { Pool } = pg;

export type Queryable = Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>;

let poolInstance: pg.Pool | null = null;
let poolConnectionString: string | null = null;

function parseSslConfig(connectionString: string): pg.PoolConfig['ssl'] {
  const explicit = (process.env.DATABASE_SSL || '').trim().toLowerCase();
  if (explicit === 'disable' || explicit === 'false' || explicit === '0') {
    return false;
  }
  if (explicit === 'require' || explicit === 'true' || explicit === '1') {
    return { rejectUnauthorized: true };
  }
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
    if (sslMode === 'disable') return false;
    if (sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'verify-ca') {
      return { rejectUnauthorized: true };
    }
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return false;
    }
    // Managed hosts (e.g., Neon, Cloud SQL, Supabase, RDS) require TLS by default
    return { rejectUnauthorized: true };
  } catch {
    return process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false;
  }
}

function normalizePoolConnectionString(connectionString: string, ssl: pg.PoolConfig['ssl']): string {
  if (!ssl) return connectionString;
  try {
    const parsed = new URL(connectionString);
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
    if (sslMode === 'prefer' || sslMode === 'require' || sslMode === 'verify-ca') {
      parsed.searchParams.set('sslmode', 'verify-full');
      return parsed.toString();
    }
  } catch {
    // Keep original connection string if URL parsing fails
  }
  return connectionString;
}

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim() || '';
  return Boolean(url && !url.includes('MY_DATABASE_URL'));
}

export function getDatabasePool(): pg.Pool {
  const connectionString = process.env.DATABASE_URL?.trim() || '';
  if (!connectionString || connectionString.includes('MY_DATABASE_URL')) {
    throw new Error('DATABASE_URL is not configured.');
  }
  if (poolInstance && poolConnectionString === connectionString) {
    return poolInstance;
  }
  const rawMax = Number(process.env.DATABASE_POOL_MAX);
  const max = Number.isFinite(rawMax) && rawMax >= 1 && rawMax <= 50 ? Math.floor(rawMax) : 10;
  const ssl = parseSslConfig(connectionString);

  const pool = new Pool({
    connectionString: normalizePoolConnectionString(connectionString, ssl),
    ssl,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });

  pool.on('error', (err) => {
    // Log sanitized error message only — never emit connection strings or credentials
    logEvent('error', 'postgres_pool_error', {
      code: (err as { code?: string }).code || 'unknown',
      message: err.message,
    });
  });

  poolInstance = pool;
  poolConnectionString = connectionString;
  return pool;
}

export async function dbQuery<T extends pg.QueryResultRow = any>(
  text: string,
  params?: ReadonlyArray<unknown>,
  client?: Queryable
): Promise<pg.QueryResult<T>> {
  const executor = client || getDatabasePool();
  return executor.query<T>(text, params ? [...params] : undefined);
}

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
  pool?: pg.Pool
): Promise<T> {
  const targetPool = pool || getDatabasePool();
  const client = await targetPool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      logEvent('error', 'postgres_rollback_failed', {
        message: rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr),
      });
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function connectWithRetry(
  options: { maxAttempts?: number; baseDelayMs?: number } = {}
): Promise<void> {
  const maxAttempts = Math.max(1, Math.min(10, options.maxAttempts ?? 5));
  const baseDelayMs = Math.max(100, options.baseDelayMs ?? 500);

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await dbQuery('SELECT 1 AS ok');
      logEvent('info', 'postgres_connected', { attempt });
      return;
    } catch (err) {
      lastErr = err;
      const delayMs = Math.min(8000, baseDelayMs * Math.pow(2, attempt - 1));
      logEvent('warn', 'postgres_connect_retry', {
        attempt,
        maxAttempts,
        delayMs,
        message: err instanceof Error ? err.message : String(err),
      });
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to connect to PostgreSQL.');
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  configured: boolean;
  latencyMs?: number;
  error?: string;
}> {
  if (!isDatabaseConfigured()) {
    return { ok: false, configured: false, error: 'DATABASE_URL not configured' };
  }
  const start = Date.now();
  try {
    await dbQuery('SELECT 1 AS ok');
    return { ok: true, configured: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Database health check failed',
    };
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (!poolInstance) return;
  const toClose = poolInstance;
  poolInstance = null;
  poolConnectionString = null;
  try {
    await toClose.end();
    logEvent('info', 'postgres_pool_closed');
  } catch (err) {
    logEvent('error', 'postgres_pool_close_error', {
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
