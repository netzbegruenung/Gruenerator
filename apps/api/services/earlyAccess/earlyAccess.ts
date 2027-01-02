/**
 * Early access („Next“): features that are not open to everybody yet. A feature
 * has a stage per country, set by an instance admin under `/admin/next`; in the
 * stage `next` people ask for it and are unlocked one by one. `hasEarlyAccess`
 * is the one answer to "may this person use it", for REST, chat and MCP; the
 * web and the app only hide what it would refuse.
 *
 * Read fresh from the database, not from the session, so a change works without
 * signing in again.
 *
 * `profiles.sites_unlocked` mirrors the grant for Websites because older clients
 * read it from the session. It decides nothing here; whoever writes the grant
 * writes it in the same statement: here and in `setUserSites` of the user list.
 */
import {
  EARLY_ACCESS_FEATURES,
  type EarlyAccessAdminEntry,
  type EarlyAccessCountry,
  type EarlyAccessEntry,
  type EarlyAccessFeature,
  earlyAccessFeatureSchema,
  type EarlyAccessFeatureStages,
  type EarlyAccessOverview,
  type EarlyAccessStage,
} from '@gruenerator/contracts';
import { type RequestHandler } from 'express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { type EarlyAccessRow, type EarlyAccessStageRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isAdminByEmail } from '../../utils/adminEmails.js';
import { createLogger } from '../../utils/logger.js';
import { MAIL_INBOX_ADMIN_ONLY } from '../mailInbox/adminOnlyGate.js';
import { createNotification } from '../notifications/NotificationService.js';
import { closeSiteRoomsOf } from '../sites/userSiteTrash.js';

const log = createLogger('earlyAccess');

/** Null for a stored feature that is no longer offered here. */
const knownFeature = (feature: string): EarlyAccessFeature | null =>
  earlyAccessFeatureSchema.safeParse(feature).data ?? null;

const statusOf = (grantedAt: Date | null) => (grantedAt ? 'granted' : 'requested');

const FEATURES = earlyAccessFeatureSchema.options;

/**
 * The stage in both countries until an admin sets another one. A product with a
 * list of its own has no „Next“: what it serves is open to everybody there, and
 * of these features that is only the Terminumfragen.
 */
const DEFAULT_STAGES: Record<EarlyAccessFeature, EarlyAccessStage> =
  CURRENT_PRODUCT.apiPrefixes === null
    ? {
        'studio-ki-schnitt': 'next',
        sites: 'next',
        meetings: 'next',
        kalender: 'next',
        parteitage: 'admins',
        terminumfragen: 'admins',
        'mail-eingang': 'admins',
      }
    : {
        'studio-ki-schnitt': 'admins',
        sites: 'admins',
        meetings: 'admins',
        kalender: 'admins',
        parteitage: 'admins',
        terminumfragen: 'all',
        'mail-eingang': 'admins',
      };

/** The stored or default stage, unless a code gate holds the feature back. */
const effectiveStage = (feature: EarlyAccessFeature, stage: EarlyAccessStage): EarlyAccessStage =>
  MAIL_INBOX_ADMIN_ONLY && feature === 'mail-eingang' ? 'admins' : stage;

interface FeatureAccess {
  userId: string;
  feature: EarlyAccessFeature;
  stage: EarlyAccessStage;
  isRequested: boolean;
  isAllowed: boolean;
}

/** The rule, for every pair of person and feature. Unknown people are left out. */
async function readAccess(
  userIds: readonly string[],
  features: readonly EarlyAccessFeature[]
): Promise<FeatureAccess[]> {
  if (userIds.length === 0) return [];
  const rows = await getPostgresInstance().query<{
    id: string;
    email: string | null;
    is_admin: boolean | null;
    feature: EarlyAccessFeature;
    stage: EarlyAccessStage;
    is_requested: boolean;
    is_granted: boolean;
  }>(
    `SELECT p.id, p.email, p.is_admin, f.feature,
            COALESCE(s.stage, f.default_stage) AS stage,
            r.user_id IS NOT NULL AS is_requested,
            r.granted_at IS NOT NULL AS is_granted
     FROM profiles p
     CROSS JOIN unnest($2::text[], $3::text[]) AS f(feature, default_stage)
     LEFT JOIN early_access_stages s
       ON s.feature = f.feature
      AND s.country = CASE WHEN p.locale = 'de-AT' THEN 'de-AT' ELSE 'de-DE' END
     LEFT JOIN early_access_requests r ON r.user_id = p.id AND r.feature = f.feature
     WHERE p.id = ANY($1::uuid[])`,
    [userIds, features, features.map((feature) => DEFAULT_STAGES[feature])]
  );
  return rows.map((row) => {
    const stage = effectiveStage(row.feature, row.stage);
    return {
      userId: row.id,
      feature: row.feature,
      stage,
      isRequested: row.is_requested,
      isAllowed:
        row.is_admin === true ||
        isAdminByEmail(row.email) ||
        stage === 'all' ||
        (stage === 'next' && row.is_granted),
    };
  });
}

export async function hasEarlyAccess(
  userId: string,
  feature: EarlyAccessFeature,
  email?: string | null
): Promise<boolean> {
  if (isAdminByEmail(email)) return true;
  const [access] = await readAccess([userId], [feature]);
  return access?.isAllowed ?? false;
}

/** `hasEarlyAccess` for many people in one query: those of `userIds` who may use it. */
export async function whoHasEarlyAccess(
  userIds: readonly string[],
  feature: EarlyAccessFeature
): Promise<Set<string>> {
  const access = await readAccess(userIds, [feature]);
  return new Set(access.filter(({ isAllowed }) => isAllowed).map(({ userId }) => userId));
}

/** What the person may use or waits for, and what „Next“ offers them. */
export async function getOwnEarlyAccess(userId: string): Promise<EarlyAccessOverview> {
  const access = await readAccess([userId], FEATURES);
  return {
    entries: access.flatMap(({ feature, stage, isRequested, isAllowed }): EarlyAccessEntry[] => {
      if (isAllowed) return [{ feature, status: 'granted' }];
      return stage === 'next' && isRequested ? [{ feature, status: 'requested' }] : [];
    }),
    offered: FEATURES.filter((id) =>
      access.some(({ feature, stage }) => feature === id && stage === 'next')
    ),
  };
}

/**
 * Replaces the open requests with `features`. What is granted stays, listed or
 * not, and so does a request for a feature that is not offered at the moment.
 */
export async function replaceEarlyAccessRequests(
  userId: string,
  features: readonly EarlyAccessFeature[]
): Promise<EarlyAccessOverview> {
  const { offered } = await getOwnEarlyAccess(userId);
  await getPostgresInstance().query(
    `WITH dropped AS (
       DELETE FROM early_access_requests
       WHERE user_id = $1::uuid AND granted_at IS NULL
         AND feature = ANY($3::text[]) AND feature <> ALL($2::text[])
     )
     INSERT INTO early_access_requests (user_id, feature)
     SELECT $1::uuid, unnest($2::text[])
     ON CONFLICT (user_id, feature) DO NOTHING`,
    [userId, features.filter((feature) => offered.includes(feature)), offered]
  );
  return getOwnEarlyAccess(userId);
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

/** The stage of every feature in both countries. */
export async function listFeatureStages(): Promise<EarlyAccessFeatureStages[]> {
  const rows = await getPostgresInstance().query<
    Pick<EarlyAccessStageRow, 'feature' | 'country' | 'stage'>
  >('SELECT feature, country, stage FROM early_access_stages', []);
  return FEATURES.map((feature) => {
    const stageIn = (country: EarlyAccessCountry) =>
      effectiveStage(
        feature,
        rows.find((row) => row.feature === feature && row.country === country)?.stage ??
          DEFAULT_STAGES[feature]
      );
    return { feature, stages: { 'de-DE': stageIn('de-DE'), 'de-AT': stageIn('de-AT') } };
  });
}

/**
 * Sets who may use a feature in a country. `all` also grants the open requests
 * there: those people get the message they were promised, once, and keep their
 * access should the feature go back to „Next“. Returns how many that were.
 * Nothing is deleted on the way down; grants rest until the stage is back.
 */
export async function setFeatureStage(
  feature: EarlyAccessFeature,
  country: EarlyAccessCountry,
  stage: EarlyAccessStage,
  adminId: string
): Promise<number> {
  // A stage a code gate overrides is stored, but opens nothing and promises nobody.
  const opens = effectiveStage(feature, stage) === 'all';
  const unlocked = await getPostgresInstance().query<{ user_id: string }>(
    `WITH stage AS (
       INSERT INTO early_access_stages (feature, country, stage, updated_by)
       VALUES ($1, $2, $3, $4::uuid)
       ON CONFLICT (feature, country) DO UPDATE
          SET stage = EXCLUDED.stage, updated_by = EXCLUDED.updated_by, updated_at = NOW()
     ), unlocked AS (
       UPDATE early_access_requests r SET granted_at = NOW(), granted_by = $4::uuid
         FROM profiles p
        WHERE p.id = r.user_id AND r.feature = $1 AND r.granted_at IS NULL AND $5::boolean
          AND CASE WHEN p.locale = 'de-AT' THEN 'de-AT' ELSE 'de-DE' END = $2
        RETURNING r.user_id
     ), sites AS (
       UPDATE profiles SET sites_unlocked = TRUE
        WHERE $1 = 'sites' AND id IN (SELECT user_id FROM unlocked)
     )
     SELECT user_id FROM unlocked`,
    [feature, country, stage, adminId, opens]
  );
  for (const { user_id } of unlocked) {
    await notifyGranted(user_id, feature, 'Die Funktion ist jetzt für alle offen.');
  }
  if (feature === 'sites' && stage !== 'all') await closeSiteRoomsWithoutAccess();
  return unlocked.length;
}

/** Whoever may no longer use Websites must not keep writing in an open editor. */
async function closeSiteRoomsWithoutAccess(): Promise<void> {
  const owners = await getPostgresInstance().query<{ user_id: string }>(
    'SELECT DISTINCT user_id FROM user_sites WHERE deleted_at IS NULL AND user_id IS NOT NULL',
    []
  );
  const ids = owners.map(({ user_id }) => user_id);
  const allowed = await whoHasEarlyAccess(ids, 'sites');
  for (const id of ids) if (!allowed.has(id)) await closeSiteRoomsOf(id);
}

/** Open requests first, the longest waiting on top. */
export async function listAllEarlyAccess(): Promise<EarlyAccessAdminEntry[]> {
  const rows = await getPostgresInstance().query<
    Omit<EarlyAccessRow, 'granted_by'> & {
      display_name: string | null;
      email: string | null;
      country: EarlyAccessCountry;
    }
  >(
    `SELECT r.user_id, r.feature, r.requested_at, r.granted_at, p.display_name, p.email,
            CASE WHEN p.locale = 'de-AT' THEN 'de-AT' ELSE 'de-DE' END AS country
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
        country: row.country,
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
 * grant writes to the person: a second click finds nothing to change. Nor does a
 * grant that rests because the feature is not offered in their country.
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
    if (granted) {
      if (await hasEarlyAccess(userId, feature)) {
        await notifyGranted(userId, feature, 'Du kannst die Funktion ab sofort vorab testen.');
      }
    } else if (feature === 'sites') await closeSiteRoomsOf(userId);
    return true;
  }
  const existing = await postgres.queryOne(
    'SELECT 1 FROM early_access_requests WHERE user_id = $1 AND feature = $2',
    [userId, feature]
  );
  return existing !== null;
}

/** The grant stands even if the message fails. */
async function notifyGranted(
  userId: string,
  feature: EarlyAccessFeature,
  body: string
): Promise<void> {
  const { title, path } = EARLY_ACCESS_FEATURES[feature];
  try {
    await createNotification({
      userId,
      type: 'early_access_granted',
      title: `${title} ist für dich freigeschaltet`,
      body,
      actionUrl: path,
      metadata: { feature },
    });
  } catch (error) {
    log.error('[earlyAccess] notifying the person failed', { userId, feature, error });
  }
}
