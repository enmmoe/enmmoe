# enmmoe Production Deployment, Migration & Rollback Runbook

## 1. Required External Services & Secrets
Set these in Cloud Run / Secret Manager (never commit real values):

| Variable | Purpose | Required for Production |
|---|---|---|
| `NODE_ENV=production` | Disables preview/dev auto-session bypass and preview verification codes | Yes |
| `SESSION_SECRET` | 32+ byte random secret for signing Bearer session tokens (`openssl rand -hex 32`) | Yes |
| `MEDIA_SIGNING_SECRET` | 32+ byte random secret for signed private DM attachment URLs | Yes |
| `ALLOW_PREVIEW_AUTH=false` | Explicitly locks off `/api/auth/dev-session` | Yes |
| `DATABASE_URL` | Managed PostgreSQL 15+ connection string (TLS enabled) | Yes |
| `REDIS_URL` | Managed Redis URL for shared rate limiting & multi-instance WebSocket pub/sub | Yes (multi-instance) |
| `STORAGE_PROVIDER` / `STORAGE_BUCKET` / `STORAGE_CDN_URL` | GCS / Cloudflare R2 / S3 bucket for uploads & WebP/AVIF transforms | Yes |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Transactional email (verification & alerts) | Yes |
| `FCM_SERVER_KEY` or `FIREBASE_SERVICE_ACCOUNT_JSON` / `APNS_KEY_ID` / `APNS_TEAM_ID` | Native push notifications | Optional (for push) |
| `SENTRY_DSN` | Error monitoring & alerting | Recommended |
| `GEMINI_API_KEY` / `TELEGRAM_BOT_TOKEN` / `YOUTUBE_API_KEY` | Optional integrated features | If enabled |

## 2. Safe Database Migration Steps
1. **Backup**
   ```bash
   cp .data/social-db.json .data/backups/social-db-cutover-$(date +%Y%m%d-%H%M%S).json
   ```
2. **Apply Schema to Staging PostgreSQL**
   ```bash
   psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/schema.sql
   ```
3. **Dry-Run & Generate Idempotent Import SQL**
   ```bash
   npx tsx db/migrate-from-json.ts --emit-sql .data/backups/migration-import.sql
   ```
   Review the printed JSON reconciliation report (`users`, `conversations`, `messages`, `messageReactions`, `readingStreaks`, `reports`, `orphanMessages`, `sourceSha256`).
4. **Import & Reconcile Counts**
   ```bash
   psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f .data/backups/migration-import.sql
   psql "$STAGING_DATABASE_URL" -c "SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM conversations) AS conversations, (SELECT COUNT(*) FROM messages) AS messages, (SELECT COUNT(*) FROM reading_streaks) AS reading_streaks, (SELECT COUNT(*) FROM reports) AS reports;"
   ```
   Confirm counts match the reconciliation report before moving to production.
5. **Account Claiming for Existing Demo Accounts**
   Existing accounts (`user-me`, `user-1`..`user-6`) have no password until explicitly claimed via `POST /api/auth/claim` (or linked to verified OAuth/Firebase Auth UIDs). Once claimed, passwords are stored as salted `scrypt` hashes and cannot be overwritten anonymously.

## 3. Rollback Procedure
- `.data/social-db.json` and `.data/backups/*.json` are never deleted by migration scripts.
- If staging or cutover verification fails:
  1. Roll back Cloud Run revision to the previous image.
  2. Restore PostgreSQL from the pre-cutover automated snapshot (Point-in-Time Recovery) if partial writes occurred.
  3. Re-verify SHA-256 checksum of `.data/backups/social-db-cutover-*.json`.

## 4. Multi-Instance Scaling Checklist
- Replace in-memory `createRateLimiter` backing store with Redis (`INCR` + `PEXPIRE` via `REDIS_URL`).
- Bridge WebSocket `broadcastSocialEvent()` across instances using Redis Pub/Sub channel `enmmoe:social-events`.
- Move `activeSessionsByJti` to `user_sessions` table or Redis so logouts take effect immediately across all containers.
- Move `verificationMap` to Redis with 600s TTL so email codes work across replicas.
- Enable Cloud Storage presigned uploads + CDN image transformations (`format=auto,width=300|720|1080,quality=80-82`) and keep DM attachment buckets private with short-lived signed URLs (`signPrivateMediaAccess`).
- Set up automated daily DB backups (30-day retention), uptime checks on `GET /api/health`, and alerts on HTTP `5xx` spikes or elevated `429`/`401` rates.
