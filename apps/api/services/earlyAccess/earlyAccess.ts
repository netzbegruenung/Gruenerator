/**
 * Early access („Next“): people ask for a feature, an instance admin unlocks it
 * per person. `hasEarlyAccess` is the one answer to "may this person use it",
 * for REST, chat and MCP; the web only hides what it would refuse.
 *
 * Read fresh from the database, not from the session, so an unlock works
 * without signing in again.
 *
 * Websites had an unlock before (`profiles.sites_unlocked`, `sitesEntitlement.ts`),
 * and that stays what the API and Hocuspocus ask. Whoever writes one writes the
 * other in the same statement: here and in `setUserSites` of the user list.
 */
import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessAdminEntry,
  type EarlyAccessEntry,
  type EarlyAccessFeature,
  earlyAccessFeatureSchema,
} from '@gruenerator/contracts';
import { type RequestHandler } from 'express';

import { type EarlyAccessRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';
import { isAdminByEmail } from '../../utils/adminEmails.js';
import { createLogger } from '../../utils/logger.js';
import { createNotification } from '../notifications/NotificationService.js';
import { closeSiteRoomsOf } from '../sites/userSiteTrash.js';

const log = createLogger('earlyAccess');

/** Null for a stored feature that is no longer offered here. */
const knownFeature = (feature: string): EarlyAccessFeature | null =>
  earlyAccessFeatureSchema.safeParse(feature).data ?? null;

const statusOf = (grantedAt: Date | null) => (grantedAt ? 'granted' : 'requested');

export async function listOwnEarlyAccess(userId: string): Promise<EarlyAccessEntry[]> {
  const rows = await getPostgresInstance().query<Pick<EarlyAccessRow, 'feature' | 'granted_at'>>(
    'SELECT feature, granted_at FROM early_access_requests WHERE user_id = $1',
    [userId]
  );
  return rows.flatMap((row) => {
    const feature = knownFeature(row.feature);
    return feature ? [{ feature, status: statusOf(row.granted_at) }] : [];
  });
}

/** Replaces the open requests with `features`. What is granted stays, listed or not. */
export async function replaceEarlyAccessRequests(
  userId: string,
  features: readonly EarlyAccessFeature[]
): Promise<EarlyAccessEntry[]> {
  await getPostgresInstance().query(
    `WITH dropped AS (
       DELETE FROM early_access_requests
       WHERE user_id = $1::uuid AND granted_at IS NULL AND feature <> ALL($2::text[])
     )
     INSERT INTO early_access_requests (user_id, feature)
     SELECT $1::uuid, unnest($2::text[])
     ON CONFLICT (user_id, feature) DO NOTHING`,
    [userId, features]
  );
  return listOwnEarlyAccess(userId);
}

export async function hasEarlyAccess(
  userId: string,
  feature: EarlyAccessFeature,
  email?: string | null
): Promise<boolean> {
  if (await isInstanceAdmin(userId, email)) return true;
  const row = await getPostgresInstance().queryOne(
    `SELECT 1 FROM early_access_requests
     WHERE user_id = $1 AND feature = $2 AND granted_at IS NOT NULL`,
    [userId, feature]
  );
  return row !== null;
}

/** `hasEarlyAccess` for many people in one query: those of `userIds` who may use it. */
export async function whoHasEarlyAccess(
  userIds: readonly string[],
  feature: EarlyAccessFeature
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await getPostgresInstance().query<{
    id: string;
    email: string | null;
    is_allowed: boolean;
  }>(
    `SELECT p.id, p.email, (p.is_admin IS TRUE OR r.user_id IS NOT NULL) AS is_allowed
     FROM profiles p
     LEFT JOIN early_access_requests r
       ON r.user_id = p.id AND r.feature = $2 AND r.granted_at IS NOT NULL
     WHERE p.id = ANY($1::uuid[])`,
    [userIds, feature]
  );
  return new Set(
    rows.filter((row) => row.is_allowed || isAdminByEmail(row.email)).map(({ id }) => id)
  );
}

/** Route gate. Run after `requireAuth`. */
export function requireEarlyAccess(feature: EarlyAccessFeature): RequestHandler {
  return async (req, res, next) => {
    const user = (req as { user?: { id?: string; email?: string | null } }).user;
    try {
      if (user?.id && (await hasEarlyAccess(user.id, feature, user.email))) {
        next();
        return;
      }
    } catch (error) {
      next(error);
      return;
    }
    res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: `${EARLY_ACCESS_FEATURES[feature].title} ist für dein Konto nicht freigeschaltet.`,
    });
  };
}

// ── Admin ───────────────────────────────────────────────────────────────────

/** Open requests first, the longest waiting on top. */
export async function listAllEarlyAccess(): Promise<EarlyAccessAdminEntry[]> {
  const rows = await getPostgresInstance().query<
    Omit<EarlyAccessRow, 'granted_by'> & { display_name: string | null; email: string | null }
  >(
    `SELECT r.user_id, r.feature, r.requested_at, r.granted_at, p.display_name, p.email
     FROM early_access_requests r
     JOIN profiles p ON p.id = r.user_id
     ORDER BY (r.granted_at IS NOT NULL), r.requested_at`,
    []
  );
  return rows.flatMap((row) => {
    const feature = knownFeature(row.feature);
    if (!feature) return [];
    return [
      {
        userId: row.user_id,
        name: row.display_name,
        email: row.email,
        feature,
        status: statusOf(row.granted_at),
        requestedAt: new Date(row.requested_at).toISOString(),
        grantedAt: row.granted_at ? new Date(row.granted_at).toISOString() : null,
      },
    ];
  });
}

/**
 * Unlocks a requested feature or takes it back (it is a request again then).
 * False when the person never asked for it. Only the step from request to
 * grant writes to the person: a second click finds nothing to change.
 */
export async function setEarlyAccessGranted(
  userId: string,
  feature: EarlyAccessFeature,
  granted: boolean,
  adminId: string
): Promise<boolean> {
  const postgres = getPostgresInstance();
  const changed = await postgres.queryOne(
    `WITH changed AS (
       UPDATE early_access_requests
          SET granted_at = CASE WHEN $3::boolean THEN NOW() END,
              granted_by = CASE WHEN $3::boolean THEN $4::uuid END
        WHERE user_id = $1::uuid AND feature = $2 AND (granted_at IS NOT NULL) <> $3::boolean
        RETURNING user_id, feature
     ), sites AS (
       UPDATE profiles SET sites_unlocked = $3::boolean
        WHERE id IN (SELECT user_id FROM changed WHERE feature = 'sites')
     )
     SELECT feature FROM changed`,
    [userId, feature, granted, adminId]
  );
  if (changed) {
    if (granted) await notifyGranted(userId, feature);
    else if (feature === 'sites') await closeSiteRoomsOf(userId);
    return true;
  }
  const existing = await postgres.queryOne(
    'SELECT 1 FROM early_access_requests WHERE user_id = $1 AND feature = $2',
    [userId, feature]
  );
  return existing !== null;
}

/** The grant stands even if the message fails. */
async function notifyGranted(userId: string, feature: EarlyAccessFeature): Promise<void> {
  const { title, path } = EARLY_ACCESS_FEATURES[feature];
  try {
    await createNotification({
      userId,
      type: 'early_access_granted',
      title: `${title} ist für dich freigeschaltet`,
      body: 'Du kannst die Funktion ab sofort vorab testen.',
      actionUrl: path,
      metadata: { feature },
    });
  } catch (error) {
    log.error('[earlyAccess] notifying the person failed', { userId, feature, error });
  }
}
