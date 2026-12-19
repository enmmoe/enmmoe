const REDACTED_KEYS = new Set([
  'password',
  'passwordHash',
  'salt',
  'token',
  'authorization',
  'cookie',
  'secret',
  'code',
  'smtpPass',
  'apiKey',
]);

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k) || /secret|password|token|key/i.test(k)) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeMeta(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: 'enmmoe-api',
    event,
    ...(meta ? { meta: sanitizeMeta(meta) } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function getProductionInfraStatus() {
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    database: {
      mode: process.env.DATABASE_URL ? 'postgres_configured_pending_cutover' : 'local_json_fallback',
      configured: Boolean(process.env.DATABASE_URL),
    },
    redis: {
      configured: Boolean(process.env.REDIS_URL),
      role: 'rate_limiting_and_ws_pubsub',
    },
    storage: {
      provider: process.env.STORAGE_BUCKET ? process.env.STORAGE_PROVIDER || 'gcs' : 'local_dev',
      configured: Boolean(process.env.STORAGE_BUCKET),
    },
    smtp: {
      configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
    },
    push: {
      fcmConfigured: Boolean(process.env.FCM_SERVER_KEY || process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
      apnsConfigured: Boolean(process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID),
    },
    monitoring: {
      sentryConfigured: Boolean(process.env.SENTRY_DSN),
    },
  };
}
