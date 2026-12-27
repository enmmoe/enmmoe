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
  'privateKey',
  'imagekitPrivateKey',
]);

function redactUrlCredentials(value: string): string {
  return value.replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, '$1[REDACTED]@');
}

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k) || /secret|password|token|key/i.test(k)) {
      clean[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      clean[k] = redactUrlCredentials(v);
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
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  const dbConfigured = Boolean(dbUrl && !dbUrl.includes('MY_DATABASE_URL'));
  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const appsScriptUrl = (process.env.GOOGLE_APPS_SCRIPT_MAIL_URL || '').trim();
  const appsScriptSecret = (process.env.GOOGLE_APPS_SCRIPT_MAIL_SECRET || '').trim();
  let appsScriptConfigured = false;
  if (appsScriptUrl && appsScriptSecret.length >= 32) {
    try {
      const parsed = new URL(appsScriptUrl);
      appsScriptConfigured =
        parsed.protocol === 'https:' &&
        parsed.hostname === 'script.google.com' &&
        parsed.port === '' &&
        parsed.username === '' &&
        parsed.password === '' &&
        parsed.search === '' &&
        parsed.hash === '' &&
        /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(parsed.pathname);
    } catch {
      appsScriptConfigured = false;
    }
  }
  const imagekitConfigured = Boolean(
    process.env.IMAGEKIT_PUBLIC_KEY?.trim() &&
      process.env.IMAGEKIT_PRIVATE_KEY?.trim() &&
      process.env.IMAGEKIT_URL_ENDPOINT?.trim()
  );
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    database: {
      mode: dbConfigured ? 'postgres_configured_pending_cutover' : 'local_json_fallback',
      configured: dbConfigured,
    },
    redis: {
      configured: Boolean(process.env.REDIS_URL),
      role: 'rate_limiting_and_ws_pubsub',
    },
    storage: {
      provider: imagekitConfigured
        ? 'imagekit'
        : process.env.STORAGE_BUCKET
        ? process.env.STORAGE_PROVIDER || 'gcs'
        : 'local_dev',
      configured: Boolean(imagekitConfigured || process.env.STORAGE_BUCKET),
      imagekitConfigured,
    },
    smtp: {
      configured: smtpConfigured,
    },
    emailRelay: {
      provider: appsScriptConfigured ? 'apps_script' : smtpConfigured ? 'smtp' : 'none',
      configured: appsScriptConfigured || smtpConfigured,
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
