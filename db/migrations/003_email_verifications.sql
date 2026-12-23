-- enmmoe Migration 003: Persistent Email Verification & Multi-Instance Proof Replay Protection
-- Additive, idempotent migration. Does not alter or drop any existing tables or records.
-- Never stores plaintext verification codes, raw proof tokens, passwords, or SMTP secrets.

CREATE TABLE IF NOT EXISTS email_verifications (
  id                    TEXT PRIMARY KEY,
  email                 TEXT NOT NULL,
  user_id               TEXT REFERENCES users(id) ON DELETE SET NULL,
  code_hash             TEXT NOT NULL,
  code_salt             TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'verified', 'consumed', 'locked', 'expired', 'superseded')),
  attempts              INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts          INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1 AND max_attempts <= 20),
  expires_at            TIMESTAMPTZ NOT NULL,
  locked_at             TIMESTAMPTZ,
  verified_at           TIMESTAMPTZ,
  proof_jti             TEXT,
  proof_expires_at      TIMESTAMPTZ,
  proof_consumed_at     TIMESTAMPTZ,
  consumed_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT email_verifications_email_lower_chk
    CHECK (email = LOWER(BTRIM(email)) AND LENGTH(email) BETWEEN 3 AND 254),
  CONSTRAINT email_verifications_hash_nonempty_chk
    CHECK (LENGTH(code_hash) >= 32 AND LENGTH(code_salt) >= 16),
  CONSTRAINT email_verifications_attempts_bound_chk
    CHECK (attempts <= max_attempts),
  CONSTRAINT email_verifications_proof_consistency_chk
    CHECK (
      (proof_jti IS NULL AND proof_expires_at IS NULL AND proof_consumed_at IS NULL)
      OR (proof_jti IS NOT NULL AND proof_expires_at IS NOT NULL)
    ),
  CONSTRAINT email_verifications_consumed_timestamp_chk
    CHECK (status <> 'consumed' OR proof_consumed_at IS NOT NULL)
);

-- At most one active pending challenge per normalized email address.
CREATE UNIQUE INDEX IF NOT EXISTS email_verifications_active_email_uidx
  ON email_verifications (email)
  WHERE status = 'pending';

-- Globally unique single-use proof-token identifier across all backend instances.
CREATE UNIQUE INDEX IF NOT EXISTS email_verifications_proof_jti_uidx
  ON email_verifications (proof_jti)
  WHERE proof_jti IS NOT NULL;

-- Fast lookup for email-scoped verification history and /api/email/send-message authorization.
CREATE INDEX IF NOT EXISTS email_verifications_email_created_idx
  ON email_verifications (email, created_at DESC);

-- Fast lookup for authenticated user-bound email verifications.
CREATE INDEX IF NOT EXISTS email_verifications_user_status_idx
  ON email_verifications (user_id, status)
  WHERE user_id IS NOT NULL;

-- Supports safe, low-cost periodic pruning of expired and stale verification records.
CREATE INDEX IF NOT EXISTS email_verifications_cleanup_idx
  ON email_verifications (status, expires_at, proof_expires_at);
