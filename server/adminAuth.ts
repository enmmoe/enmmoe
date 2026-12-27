import crypto from 'crypto';
import type express from 'express';
import type { AuthenticatedRequest } from './auth.js';
import { isDatabaseConfigured } from './db.js';
import { logEvent } from './infra.js';
import { findAuthCredentialByUserId } from './pgRepositories.js';

export interface LiveAdminCredential {
  user_id: string;
  username?: string;
  role: string;
}

export interface OwnerAdminAuthDeps {
  isDatabaseConfigured: () => boolean;
  findCredentialByUserId: (userId: string) => Promise<LiveAdminCredential | null>;
  getConfiguredAdminUserId?: () => string | null;
}

export type OwnerAdminCheckResult =
  | {
      ok: true;
      adminUserId: string;
      username: string;
    }
  | {
      ok: false;
      status: 401 | 403 | 503;
      code:
        | 'AUTH_REQUIRED'
        | 'DB_UNAVAILABLE'
        | 'ADMIN_NOT_CONFIGURED'
        | 'NOT_OWNER_ADMIN'
        | 'ROLE_NOT_ADMIN'
        | 'DB_CHECK_FAILED';
      error: string;
    };

export function getConfiguredAdminUserId(): string | null {
  const raw = (process.env.ADMIN_USER_ID || '').trim();
  if (!raw || raw.length > 128) return null;
  if (/^MY_ADMIN_USER_ID$/i.test(raw) || raw.includes(' ')) return null;
  return raw;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

const DEFAULT_DEPS: OwnerAdminAuthDeps = {
  isDatabaseConfigured,
  findCredentialByUserId: (userId: string) => findAuthCredentialByUserId(userId),
  getConfiguredAdminUserId,
};

/**
 * Verifies single-owner administrator access strictly against live database state.
 * Fails closed when:
 * - Request has no authenticated session
 * - PostgreSQL is not configured or cannot be reached
 * - ADMIN_USER_ID is missing or invalid
 * - Authenticated userId does not match ADMIN_USER_ID (timing-safe comparison)
 * - Account has no live user_auth_credentials row (e.g., Telegram-only/preview session)
 * - Live user_auth_credentials.role is not 'admin'
 *
 * Never trusts cached session role claims, client headers, or request bodies.
 */
export async function verifyOwnerAdminAccess(
  auth: AuthenticatedRequest['auth'] | undefined,
  deps: OwnerAdminAuthDeps = DEFAULT_DEPS
): Promise<OwnerAdminCheckResult> {
  if (!auth || typeof auth.userId !== 'string' || !auth.userId.trim()) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error: 'Authentication required.',
    };
  }

  if (!deps.isDatabaseConfigured()) {
    return {
      ok: false,
      status: 503,
      code: 'DB_UNAVAILABLE',
      error: 'Administrator actions require a configured PostgreSQL database.',
    };
  }

  const configuredAdminId = (deps.getConfiguredAdminUserId || getConfiguredAdminUserId)();
  if (!configuredAdminId) {
    return {
      ok: false,
      status: 503,
      code: 'ADMIN_NOT_CONFIGURED',
      error: 'Administrator owner identity is not configured on the server.',
    };
  }

  const sessionUserId = auth.userId.trim();
  if (!timingSafeStringEqual(sessionUserId, configuredAdminId)) {
    return {
      ok: false,
      status: 403,
      code: 'NOT_OWNER_ADMIN',
      error: 'Forbidden: only the authorized administrator may perform this action.',
    };
  }

  let credential: LiveAdminCredential | null;
  try {
    credential = await deps.findCredentialByUserId(sessionUserId);
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'DB_CHECK_FAILED',
      error: 'Unable to verify administrator privileges at this time.',
    };
  }

  if (
    !credential ||
    typeof credential.user_id !== 'string' ||
    !timingSafeStringEqual(credential.user_id, configuredAdminId) ||
    credential.role !== 'admin'
  ) {
    return {
      ok: false,
      status: 403,
      code: 'ROLE_NOT_ADMIN',
      error: 'Forbidden: administrator privilege is not active for this account.',
    };
  }

  return {
    ok: true,
    adminUserId: credential.user_id,
    username: credential.username || auth.username || credential.user_id,
  };
}

export function createRequireOwnerAdmin(
  deps: OwnerAdminAuthDeps = DEFAULT_DEPS
): express.RequestHandler {
  return (req, res, next) => {
    const auth = (req as AuthenticatedRequest).auth;
    verifyOwnerAdminAccess(auth, deps)
      .then((result) => {
        if (result.ok === true) {
          (req as AuthenticatedRequest & { verifiedAdminUserId?: string }).verifiedAdminUserId =
            result.adminUserId;
          return next();
        }
        const failure = result as Extract<OwnerAdminCheckResult, { ok: false }>;
        logEvent('warn', 'admin_access_denied', {
          userId: auth?.userId || null,
          reason: failure.code,
          status: failure.status,
          method: req.method,
          path: req.originalUrl,
        });
        return res.status(failure.status).json({ error: failure.error });
      })
      .catch(() => {
        return res.status(503).json({
          error: 'Unable to verify administrator privileges at this time.',
        });
      });
  };
}

export const requireOwnerAdmin = createRequireOwnerAdmin();

/**
 * Checks whether an authenticated session matches the configured single-owner admin
 * with live database role verification (used for conditional gating such as upload-policy).
 */
export async function isLiveOwnerAdmin(
  auth: AuthenticatedRequest['auth'] | undefined,
  deps: OwnerAdminAuthDeps = DEFAULT_DEPS
): Promise<boolean> {
  const result = await verifyOwnerAdminAccess(auth, deps);
  return result.ok;
}
