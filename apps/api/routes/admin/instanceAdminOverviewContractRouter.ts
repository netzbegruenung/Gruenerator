/**
 * ts-rest contract router for the Bundesgeschäftsstelle-instance admin
 * overview. Read-only except for the „Panda" and Sites unlocks and the admin grant, `requireInstanceAdmin`-gated per-handler like
 * skillVisibilityContractRouter/adminTemplates — `requireAuth` at the mount
 * prefix in routes.ts covers authentication only.
 */
import {
  instanceAdminOverviewContract,
  type InstanceAdminUserSummary,
} from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getAppBundleUsage } from '../../services/appBundles/appBundleUsage.js';
import { closeSiteRoomsOf } from '../../services/sites/userSiteTrash.js';
import { isPandaEntitled } from '../../services/user/pandaEntitlement.js';
import { getSherpaIdCoverage } from '../../services/user/sherpaIdCoverage.js';
import { isSitesEntitled } from '../../services/user/sitesEntitlement.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { refreshSessionUserSnapshot } from '../../utils/betterAuthSessionUser.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('instanceAdminOverviewContractRouter');

const FORBIDDEN = {
  status: 403 as const,
  body: { success: false, message: 'Keine Admin-Berechtigung.' },
};

// Sane upper bound, not real pagination — a single deployment's user base is
// small enough that a flat list is the right shape for this admin view.
const USER_LIST_LIMIT = 1000;

interface ProfileRow {
  id: string;
  email: string | null;
  display_name: string | null;
  is_admin: boolean;
  last_login: string | null;
  created_at: string | null;
  panda_enabled: boolean | null;
  sites_unlocked: boolean | null;
}

const PROFILE_COLUMNS =
  'id, email, display_name, is_admin, last_login, created_at, panda_enabled, sites_unlocked';

function toUserSummary(row: ProfileRow): InstanceAdminUserSummary {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isAdmin: row.is_admin,
    lastLogin: row.last_login,
    createdAt: row.created_at,
    pandaEnabled: row.panda_enabled,
    pandaEffective: isPandaEntitled(row.panda_enabled),
    sitesUnlocked: isSitesEntitled(row.sites_unlocked),
  };
}

/** `q` is matched literally — `%`/`_` typed by the admin are not wildcards. */
function toLikePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

interface ProfileRolesRow {
  id: string;
  email: string | null;
  display_name: string | null;
  roles: Record<string, unknown>[] | null;
}

const s = initServer();

export const instanceAdminOverviewContractRouter = s.router(instanceAdminOverviewContract, {
  listUsers: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      if (!(await requireInstanceAdmin(authedUser.id, authedUser.email))) return FORBIDDEN;

      const q = args.query.q;
      const postgres = getPostgresInstance();
      const rows = await postgres.query<ProfileRow>(
        q
          ? `SELECT ${PROFILE_COLUMNS}
             FROM profiles
             WHERE email ILIKE $2 ESCAPE '\\' OR display_name ILIKE $2 ESCAPE '\\'
             ORDER BY created_at DESC NULLS LAST LIMIT $1`
          : `SELECT ${PROFILE_COLUMNS}
             FROM profiles ORDER BY created_at DESC NULLS LAST LIMIT $1`,
        q ? [USER_LIST_LIMIT, toLikePattern(q)] : [USER_LIST_LIMIT]
      );

      return {
        status: 200 as const,
        body: {
          success: true,
          data: rows.map(toUserSummary),
        },
      };
    } catch (error) {
      log.error('[instanceAdminOverviewContract.listUsers] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden der Nutzerliste.' },
      };
    }
  },

  setUserPanda: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      if (!(await requireInstanceAdmin(authedUser.id, authedUser.email))) return FORBIDDEN;

      const { userId } = args.params;
      const { enabled } = args.body;
      const postgres = getPostgresInstance();
      const rows = await postgres.query<ProfileRow>(
        `UPDATE profiles SET panda_enabled = $1 WHERE id = $2::uuid RETURNING ${PROFILE_COLUMNS}`,
        [enabled, userId]
      );
      const row = rows[0];
      if (!row) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Nutzer:in nicht gefunden.' },
        };
      }

      log.info(
        `[instanceAdminOverviewContract.setUserPanda] ${authedUser.id} set panda_enabled=${enabled} for ${userId}`
      );
      return { status: 200 as const, body: { success: true, data: toUserSummary(row) } };
    } catch (error) {
      log.error('[instanceAdminOverviewContract.setUserPanda] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Speichern der Freischaltung.' },
      };
    }
  },

  setUserSites: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      if (!(await requireInstanceAdmin(authedUser.id, authedUser.email))) return FORBIDDEN;

      const { userId } = args.params;
      const { enabled } = args.body;
      const postgres = getPostgresInstance();
      const rows = await postgres.query<ProfileRow>(
        // Its entry on „Next“ says the same (services/earlyAccess/earlyAccess.ts).
        `WITH granted AS (
           INSERT INTO early_access_requests (user_id, feature, granted_at, granted_by)
           SELECT id, 'sites', NOW(), $3::uuid FROM profiles WHERE id = $2::uuid AND $1::boolean
           ON CONFLICT (user_id, feature) DO UPDATE
              SET granted_at = EXCLUDED.granted_at, granted_by = EXCLUDED.granted_by
            WHERE early_access_requests.granted_at IS NULL
         ), revoked AS (
           UPDATE early_access_requests SET granted_at = NULL, granted_by = NULL
            WHERE user_id = $2::uuid AND feature = 'sites' AND NOT $1::boolean
         )
         UPDATE profiles SET sites_unlocked = $1 WHERE id = $2::uuid RETURNING ${PROFILE_COLUMNS}`,
        [enabled, userId, authedUser.id]
      );
      const row = rows[0];
      if (!row) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Nutzer:in nicht gefunden.' },
        };
      }

      if (!enabled) await closeSiteRoomsOf(userId);

      log.info(
        `[instanceAdminOverviewContract.setUserSites] ${authedUser.id} set sites_unlocked=${enabled} for ${userId}`
      );
      return { status: 200 as const, body: { success: true, data: toUserSummary(row) } };
    } catch (error) {
      log.error('[instanceAdminOverviewContract.setUserSites] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Speichern der Freischaltung.' },
      };
    }
  },

  setUserAdmin: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      if (!(await requireInstanceAdmin(authedUser.id, authedUser.email))) return FORBIDDEN;

      const { userId } = args.params;
      const { isAdmin } = args.body;
      // Locking oneself out would leave nobody able to undo it from the UI.
      if (userId === authedUser.id && !isAdmin) {
        return {
          status: 409 as const,
          body: { success: false, message: 'Die eigenen Admin-Rechte kannst du nicht entziehen.' },
        };
      }

      const postgres = getPostgresInstance();
      const rows = await postgres.query<ProfileRow>(
        `UPDATE profiles SET is_admin = $1 WHERE id = $2::uuid RETURNING ${PROFILE_COLUMNS}`,
        [isAdmin, userId]
      );
      const row = rows[0];
      if (!row) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Nutzer:in nicht gefunden.' },
        };
      }

      // The web UI reads `is_admin` from the session; without this the frozen
      // Redis snapshot keeps the old value until the person logs in again.
      await refreshSessionUserSnapshot(userId);

      log.info(
        `[instanceAdminOverviewContract.setUserAdmin] ${authedUser.id} set is_admin=${isAdmin} for ${userId}`
      );
      return { status: 200 as const, body: { success: true, data: toUserSummary(row) } };
    } catch (error) {
      log.error('[instanceAdminOverviewContract.setUserAdmin] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Speichern der Admin-Rechte.' },
      };
    }
  },

  listRoles: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      if (!(await requireInstanceAdmin(authedUser.id, authedUser.email))) return FORBIDDEN;

      const postgres = getPostgresInstance();
      const rows = await postgres.query<ProfileRolesRow>(
        `SELECT id, email, display_name,
                (user_defaults #> '{profile,roles}') AS roles
         FROM profiles
         WHERE user_defaults #> '{profile,roles}' IS NOT NULL
         ORDER BY created_at DESC NULLS LAST LIMIT $1`,
        [USER_LIST_LIMIT]
      );

      return {
        status: 200 as const,
        body: {
          success: true,
          data: rows.map((row) => ({
            userId: row.id,
            email: row.email,
            displayName: row.display_name,
            roles: row.roles,
          })),
        },
      };
    } catch (error) {
      log.error('[instanceAdminOverviewContract.listRoles] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden der Rollenübersicht.' },
      };
    }
  },

  listAppBundles: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      if (!(await requireInstanceAdmin(authedUser.id, authedUser.email))) return FORBIDDEN;

      return { status: 200 as const, body: { success: true, data: await getAppBundleUsage() } };
    } catch (error) {
      log.error('[instanceAdminOverviewContract.listAppBundles] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden der App-Updates.' },
      };
    }
  },

  getSherpaIdCoverage: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      if (!(await requireInstanceAdmin(authedUser.id, authedUser.email))) return FORBIDDEN;

      return { status: 200 as const, body: { success: true, data: await getSherpaIdCoverage() } };
    } catch (error) {
      log.error('[instanceAdminOverviewContract.getSherpaIdCoverage] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden der Sherpa-ID-Abdeckung.' },
      };
    }
  },
});

export function mountInstanceAdminOverviewContractRouter(app: Application): void {
  createExpressEndpoints(instanceAdminOverviewContract, instanceAdminOverviewContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'instanceAdminOverviewContract'),
  });
}
