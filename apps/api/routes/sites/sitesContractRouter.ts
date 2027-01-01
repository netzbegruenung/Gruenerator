/**
 * ts-rest contract router for the /api/sites CRUD surface.
 *
 * Every route authorizes by the caller's role on the site (services/sites/siteAccess.ts); only
 * create is gated by the Sites unlock (routes.ts).
 *
 * Covers (see packages/contracts/src/contracts/sitesContract.ts):
 *   GET    /api/sites
 *   GET    /api/sites/by-handle/:handle
 *   GET    /api/sites/my-site (deprecated)
 *   POST   /api/sites/create
 *   PUT    /api/sites/:id
 *   POST   /api/sites/:id/publish
 *   POST   /api/sites/:id/draft
 *   POST   /api/sites/:id/rename, POST /api/sites/:id/duplicate
 *   GET    /api/sites/check-subdomain
 *   DELETE /api/sites/:id
 *   GET    /api/sites/:id/members, PUT|DELETE /api/sites/:id/members/:userId
 *   GET    /api/sites/:id/groups, PUT|DELETE /api/sites/:id/groups/:groupId
 *   GET|PUT|DELETE /api/sites/:id/domain, POST /api/sites/:id/domain/check
 *   GET /api/sites/:id/domain/purchase, POST /api/sites/:id/domain/offers|order
 *   POST   /api/sites/generate (SSE, see siteGenerationRoute.ts)
 *
 * Authentication: routes.ts applies requireAuth for /api/sites before this
 * router is mounted, so req.user is populated here. getUserId() still guards
 * against a missing user.
 */
import {
  checkSiteHandle,
  SITE_DOMAIN_MESSAGES,
  SITE_DOMAIN_ORDER_MESSAGES,
  SITE_EASY_LANGUAGE,
  splitDomainLabel,
  SITES_PER_ACCOUNT_MAX,
  type SiteRole,
  sitesContract,
} from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';
import { sql } from 'drizzle-orm';

import { env } from '../../config/env.js';
import { getServerConfig } from '../../config/serverConfig.js';
import { siteOrigin } from '../../config/sitesOrigin.js';
import { type UserSiteRawRow, type UserSiteRow } from '../../database/schema/sites.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import {
  addGroupShare,
  GroupShareForbiddenError,
  removeGroupShare,
} from '../../services/groups/groupShareWriter.js';
import { mayUseChatbots } from '../../services/sites/chatbot/botAccess.js';
import {
  getSiteChatbot,
  removeSiteChatbot,
  setSiteChatbot,
} from '../../services/sites/chatbot/siteChatbots.js';
import {
  checkSiteDomain,
  getSiteDomain,
  removeSiteDomain,
  setSiteDomain,
} from '../../services/sites/customDomains.js';
import {
  domainAuthCode,
  getDomainPurchase,
  offerDomains,
  placeDomainOrder,
  renewDomain,
  siteHandle,
} from '../../services/sites/domainOrders.js';
import {
  listSiteLanguages,
  refreshSiteTranslations,
  removeSiteLanguage,
  setSiteEasyText,
  setSiteTranslationText,
  siteEasyText,
  siteTranslationTexts,
  startEasyLanguageDraft,
  startSiteTranslation,
  updateSiteLanguages,
} from '../../services/sites/languages/languageVersions.js';
import { resolvePublishLocale } from '../../services/sites/publishLocale.js';
import { requireSiteRole } from '../../services/sites/siteAccess.js';
import { ensureSiteDraft, siteRoom } from '../../services/sites/siteDraftDoc.js';
import { renameSiteFor, undoSiteAiStep } from '../../services/sites/siteDraftOps.js';
import { toSite } from '../../services/sites/siteMapper.js';
import {
  listSiteMembers,
  removeSiteMember,
  setSiteMemberRole,
} from '../../services/sites/siteMembers.js';
import {
  createSiteFor,
  duplicateSiteFor,
  HANDLE_MESSAGES,
  listSitesFor,
  publishSiteFor,
  publicSiteOrigin,
  readSiteDraftStatus,
} from '../../services/sites/siteService.js';
import { trashUserSite } from '../../services/sites/userSiteTrash.js';
import { isRowId, isUniqueViolation } from '../../services/trash/ownedRowTrash.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';
import { ensureSiteChatThread } from '../chat/services/threadPersistenceService.js';

import { toEasyLanguage } from './easyLanguageTransfer.js';
import { generateSiteContentRoute } from './siteGenerationRoute.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('sitesContract');
const db = getPostgresInstance();

function getUserId(req: Request): string | undefined {
  return (req.user as UserProfile | undefined)?.id;
}

/** A role below the one a route needs answers 403; no role at all answers 404 (no existence leak). */
function denied(result: 'not_found' | 'forbidden') {
  return result === 'forbidden'
    ? { status: 403 as const, body: { error: 'Dafür fehlt dir die Berechtigung' } }
    : { status: 404 as const, body: { error: 'Website nicht gefunden' } };
}

const LANGUAGES_BLOCKED_MESSAGES = {
  unpublished: 'Veröffentliche die Website zuerst',
  pages: 'Sprachen gibt es bisher nur für Websites ohne Unterseiten',
} as const;

const UNAUTHENTICATED = { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
/** Chatbots are gated (`SITE_CHATBOT_ADMIN_ONLY`): the editor leaves the setting out on a 404. */
const CHATBOT_NOT_AVAILABLE = {
  status: 404 as const,
  body: { error: 'Chatbots gibt es noch nicht für alle.' },
};
const NOT_PERSONAL = {
  status: 409 as const,
  body: {
    error: 'Eine Projekt-Website gehört dem Projekt und wird nicht geteilt',
    code: 'not_personal' as const,
  },
};

const publicOrigin = publicSiteOrigin;

const ALLOWED_UPDATE_FIELDS = [
  'site_title',
  'tagline',
  'theme',
  'contact_email',
  'contact_phone',
  'social_links',
  'accent_color',
  'profile_image',
  'background_image',
  'sections',
  'legal',
  'meta_description',
  'meta_keywords',
] as const;

/**
 * An address change runs through Drizzle, because PostgresService strips the pg code. It lands
 * only while the site was never published (`last_published IS NULL`), in the same statement.
 */
async function updateSiteWithAddress(
  id: string,
  subdomain: string,
  body: Partial<Record<(typeof ALLOWED_UPDATE_FIELDS)[number], unknown>>
) {
  const handle = checkSiteHandle(subdomain);
  if (!handle.ok) {
    return { status: 400 as const, body: { error: HANDLE_MESSAGES[handle.reason] } };
  }

  const assignments = [sql`subdomain = ${handle.handle}`];
  for (const field of ALLOWED_UPDATE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      assignments.push(sql`${sql.identifier(field)} = ${sql.param(body[field])}`);
    }
  }

  let row: UserSiteRawRow | undefined;
  try {
    const result = await getDrizzleInstance().execute<UserSiteRawRow>(
      sql`UPDATE user_sites
          SET ${sql.join(assignments, sql`, `)}
          WHERE id = ${id} AND deleted_at IS NULL
            AND last_published IS NULL
          RETURNING *`
    );
    row = result.rows[0];
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      return { status: 400 as const, body: { error: HANDLE_MESSAGES.taken } };
    }
    throw error;
  }
  if (row) return { status: 200 as const, body: { site: toSite(row) } };

  const existing = await db.query<Pick<UserSiteRow, 'id'>>(
    'SELECT id FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
    [id]
  );
  if (existing && existing.length > 0) {
    return {
      status: 400 as const,
      body: {
        error: 'Die Adresse kann nach dem ersten Veröffentlichen nicht mehr geändert werden',
      },
    };
  }
  return { status: 404 as const, body: { error: 'Website nicht gefunden' } };
}

const s = initServer();

export const sitesContractRouter = s.router(sitesContract, {
  generateSiteContent: generateSiteContentRoute,

  listSites: async ({ req }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const sites = await listSitesFor(userId);
      return {
        status: 200 as const,
        body: { sites, public_origin: publicOrigin(), limit: SITES_PER_ACCOUNT_MAX },
      };
    } catch (error) {
      log.error('Error listing user sites:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Websites' } };
    }
  },

  getSiteByHandle: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }

      // The id is the fallback for an editor that opened under an address renamed since.
      let rows: UserSiteRow[];
      if (isRowId(params.handle)) {
        rows = await db.query<UserSiteRow>(
          'SELECT * FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
          [params.handle]
        );
      } else {
        const handle = checkSiteHandle(params.handle);
        rows = handle.ok
          ? await db.query<UserSiteRow>(
              'SELECT * FROM user_sites WHERE subdomain = $1 AND deleted_at IS NULL',
              [handle.handle]
            )
          : [];
      }
      const row = rows[0];
      if (!row) {
        return { status: 404 as const, body: { error: 'Website nicht gefunden' } };
      }
      const access = await requireSiteRole(row.id, userId, 'viewer');
      if (typeof access === 'string') return denied(access);
      const groupRows = row.group_id
        ? await db.query<{ id: string; name: string }>(
            'SELECT id, name FROM groups WHERE id = $1 AND deleted_at IS NULL',
            [row.group_id]
          )
        : [];
      const group = groupRows[0] ? { id: groupRows[0].id, name: groupRows[0].name } : null;
      return {
        status: 200 as const,
        body: {
          site: toSite(row),
          role: access.role,
          group,
          public_origin: publicOrigin(),
          locale: await resolvePublishLocale(access),
        },
      };
    } catch (error) {
      log.error('Error fetching user site by handle:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Website' } };
    }
  },

  // Deprecated: the person's own personal site. Project and shared sites are not "my site".
  getMySite: async ({ req }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }

      const result = await db.query<UserSiteRow>(
        `SELECT * FROM user_sites WHERE user_id = $1 AND group_id IS NULL AND deleted_at IS NULL
         ORDER BY updated_at DESC, id LIMIT 1`,
        [userId]
      );

      const row = result?.[0];
      return {
        status: 200 as const,
        body: { site: row ? toSite(row) : null, public_origin: publicOrigin() },
      };
    } catch (error) {
      log.error('Error fetching user site:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Website' } };
    }
  },

  createSite: async ({ req, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const created = await createSiteFor(userId, body);
      if (created.ok) return { status: 200 as const, body: { site: created.site } };
      switch (created.code) {
        case 'invalid_handle':
        case 'taken':
          return { status: 400 as const, body: { error: created.message } };
        case 'not_entitled':
        case 'forbidden':
          return { status: 403 as const, body: { error: created.message } };
        case 'limit':
          return { status: 409 as const, body: { error: created.message } };
      }
    } catch (error: unknown) {
      log.error('Error creating site:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Erstellen der Website' } };
    }
  },

  updateSite: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }

      // Address and legal notice are admin matters; the whole request is refused, never
      // applied in part.
      const min: SiteRole =
        body.subdomain !== undefined || body.legal !== undefined ? 'admin' : 'editor';
      const access = await requireSiteRole(params.id, userId, min);
      if (typeof access === 'string') return denied(access);

      // The content fields stay accepted (F0). Once the draft is seeded, the next publish
      // overwrites them from the Y.Doc.
      if (body.subdomain !== undefined) {
        return await updateSiteWithAddress(params.id, body.subdomain, body);
      }

      const updateFields: string[] = [];
      const values: unknown[] = [];
      let paramCounter = 1;

      for (const field of ALLOWED_UPDATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(body, field)) {
          updateFields.push(`${field} = $${paramCounter}`);
          values.push(body[field]);
          paramCounter++;
        }
      }

      if (updateFields.length === 0) {
        return { status: 400 as const, body: { error: 'Keine Felder zum Aktualisieren' } };
      }

      values.push(params.id);

      const result = await db.query<UserSiteRow>(
        `UPDATE user_sites
         SET ${updateFields.join(', ')}
         WHERE id = $${paramCounter} AND deleted_at IS NULL
         RETURNING *`,
        values
      );

      const row = result?.[0];
      if (!row) {
        return { status: 404 as const, body: { error: 'Website nicht gefunden' } };
      }
      return { status: 200 as const, body: { site: toSite(row) } };
    } catch (error) {
      log.error('Error updating site:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Aktualisieren der Website' } };
    }
  },

  publishSite: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const published = await publishSiteFor(userId, params.id, body.publish);
      if (published.ok) return { status: 200 as const, body: { site: published.site } };
      switch (published.code) {
        case 'not_found':
        case 'forbidden':
          return denied(published.code);
        case 'draft_unreadable':
          return {
            status: 503 as const,
            body: { error: 'Der Entwurf konnte nicht gelesen werden' },
          };
        case 'not_ready':
          return {
            status: 422 as const,
            body: {
              error: 'Die Website kann noch nicht veröffentlicht werden',
              issues: published.issues,
            },
          };
      }
    } catch (error) {
      log.error('Error publishing site:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Veröffentlichen der Website' } };
    }
  },

  renameSite: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const renamed = await renameSiteFor(userId, params.id, body.site_title);
      if (renamed.ok) return { status: 200 as const, body: { site: renamed.site } };
      switch (renamed.code) {
        case 'not_found':
        case 'forbidden':
          return denied(renamed.code);
        case 'invalid':
          return {
            status: 400 as const,
            body: { error: renamed.issues[0]?.message ?? 'Ungültiger Titel' },
          };
        case 'changed':
          return {
            status: 409 as const,
            body: { error: 'Die Website wurde gerade geändert. Bitte versuche es noch einmal.' },
          };
        case 'unavailable':
          return {
            status: 503 as const,
            body: { error: 'Der Entwurf ist gerade nicht erreichbar' },
          };
      }
    } catch (error) {
      log.error('Error renaming site:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Umbenennen der Website' } };
    }
  },

  duplicateSite: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const copied = await duplicateSiteFor(userId, params.id);
      if (copied.ok) return { status: 200 as const, body: { site: copied.site } };
      switch (copied.code) {
        case 'not_found':
          return { status: 404 as const, body: { error: copied.message } };
        case 'invalid_handle':
        case 'taken':
          return { status: 400 as const, body: { error: copied.message } };
        case 'not_entitled':
        case 'forbidden':
          return { status: 403 as const, body: { error: copied.message } };
        case 'limit':
          return { status: 409 as const, body: { error: copied.message } };
        case 'draft_unreadable':
          return { status: 503 as const, body: { error: copied.message } };
      }
    } catch (error) {
      log.error('Error duplicating site:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Duplizieren der Website' } };
    }
  },

  getSiteDraftStatus: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const access = await requireSiteRole(params.id, userId, 'viewer');
      if (typeof access === 'string') return denied(access);

      const result = await db.query<UserSiteRow>(
        'SELECT * FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
        [params.id]
      );
      const row = result?.[0];
      if (!row) {
        return { status: 404 as const, body: { error: 'Website nicht gefunden' } };
      }
      try {
        return { status: 200 as const, body: await readSiteDraftStatus(row) };
      } catch (error) {
        log.error(`Reading the draft status of ${siteRoom(row.id)} failed:`, error);
        return { status: 503 as const, body: { error: 'Der Entwurf ist gerade nicht erreichbar' } };
      }
    } catch (error) {
      log.error('Error reading site draft status:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Website' } };
    }
  },

  prepareSiteDraft: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }

      // A viewer connects to the room read-only, so the seed must not wait for an editor.
      const access = await requireSiteRole(params.id, userId, 'viewer');
      if (typeof access === 'string') return denied(access);

      const result = await db.query<UserSiteRow>(
        'SELECT * FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
        [params.id]
      );
      const row = result?.[0];
      if (!row) {
        return { status: 404 as const, body: { error: 'Website nicht gefunden' } };
      }

      // Seeded before the answer, so no editor ever connects to an empty room.
      try {
        return { status: 200 as const, body: await ensureSiteDraft(toSite(row)) };
      } catch (error) {
        log.error(`Preparing the draft of ${siteRoom(row.id)} failed:`, error);
        return { status: 503 as const, body: { error: 'Der Entwurf ist gerade nicht erreichbar' } };
      }
    } catch (error) {
      log.error('Error preparing site draft:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Website' } };
    }
  },

  undoAiEdit: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const result = await undoSiteAiStep(userId, params.id, body.undoKey);
      if (result.ok) return { status: 200 as const, body: { ok: true as const } };
      if (result.code === 'not_found' || result.code === 'forbidden') return denied(result.code);
      if (result.code === 'gone') {
        return {
          status: 410 as const,
          body: { error: 'Dieser Schritt lässt sich nicht mehr zurücknehmen' },
        };
      }
      return { status: 503 as const, body: { error: 'Der Entwurf ist gerade nicht erreichbar' } };
    } catch (error) {
      log.error('Error undoing an AI step:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Zurücknehmen' } };
    }
  },

  getSiteChatThread: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }
      const access = await requireSiteRole(params.id, userId, 'editor');
      if (typeof access === 'string') return denied(access);
      const thread = await ensureSiteChatThread(params.id, userId);
      return { status: 200 as const, body: { threadId: thread.id } };
    } catch (error) {
      log.error('Error opening the site chat thread:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Öffnen des Chats' } };
    }
  },

  checkSubdomain: async ({ query }) => {
    try {
      const handle = checkSiteHandle(query.subdomain);
      if (!handle.ok) {
        return { status: 200 as const, body: { available: false, reason: handle.reason } };
      }

      const result = await db.query<Pick<UserSiteRow, 'id'>>(
        'SELECT id FROM user_sites WHERE subdomain = $1 AND deleted_at IS NULL',
        [handle.handle]
      );

      return { status: 200 as const, body: { available: !result || result.length === 0 } };
    } catch (error) {
      log.error('Error checking subdomain:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Prüfen der Adresse' } };
    }
  },

  deleteSite: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) {
        return { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
      }

      // Into the Papierkorb (admin only; trashUserSite closes the open editors).
      const result = await trashUserSite(userId, params.id);
      if (result !== 'ok') return denied(result);

      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('Error deleting site:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Löschen der Website' } };
    }
  },

  listSiteMembers: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      return { status: 200 as const, body: { members: await listSiteMembers(params.id) } };
    } catch (error) {
      log.error('Error listing site members:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Mitglieder' } };
    }
  },

  setSiteMemberRole: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      // First, so a missing site is a 404 and not "not eligible".
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);

      const result = await setSiteMemberRole({
        siteId: params.id,
        actorId: userId,
        targetId: params.userId,
        role: body.role,
      });
      if (result === 'last_admin') {
        return {
          status: 409 as const,
          body: { error: 'Die Website braucht mindestens eine Admin', code: 'last_admin' as const },
        };
      }
      if (result === 'not_eligible') {
        return {
          status: 422 as const,
          body: {
            error: 'Die Person teilt kein Projekt mit dir und ist nicht auf der Website',
            code: 'not_eligible' as const,
          },
        };
      }
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('Error setting site member role:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Ändern der Rolle' } };
    }
  },

  removeSiteMember: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      // Leaving is for everyone with a role; removing somebody else is for admins.
      const leaving = params.userId === userId;
      const access = await requireSiteRole(params.id, userId, leaving ? 'viewer' : 'admin');
      if (typeof access === 'string') return denied(access);

      const result = await removeSiteMember({ siteId: params.id, targetId: params.userId });
      if (result === 'last_admin') {
        return {
          status: 409 as const,
          body: { error: 'Die Website braucht mindestens eine Admin', code: 'last_admin' as const },
        };
      }
      if (result === 'not_found') {
        return { status: 404 as const, body: { error: 'Mitglied nicht gefunden' } };
      }
      return { status: 204 as const, body: undefined };
    } catch (error) {
      log.error('Error removing site member:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Entfernen des Mitglieds' } };
    }
  },

  listSiteGroups: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      if (access.groupId !== null) return NOT_PERSONAL;

      const rows = await db.query<{ id: string; name: string; write: boolean }>(
        `SELECT g.id, g.name, (gcs.permissions->>'write') = 'true' AS write
           FROM group_content_shares gcs
           INNER JOIN groups g ON g.id = gcs.group_id AND g.deleted_at IS NULL
          WHERE gcs.content_type = 'user_sites' AND gcs.content_id = $1
          ORDER BY g.name`,
        [params.id]
      );
      return {
        status: 200 as const,
        body: {
          groups: (rows ?? []).map((r) => ({ groupId: r.id, name: r.name, write: r.write })),
        },
      };
    } catch (error) {
      log.error('Error listing site groups:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Projekte' } };
    }
  },

  setSiteGroup: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      if (access.groupId !== null) return NOT_PERSONAL;

      try {
        await addGroupShare({
          userId,
          groupId: params.groupId,
          contentType: 'user_sites',
          contentId: params.id,
          permissions: { read: true, write: body.write },
          onExisting: 'update-permissions',
        });
      } catch (error) {
        if (error instanceof GroupShareForbiddenError) {
          return {
            status: 403 as const,
            body: { error: 'Du darfst in diesem Projekt nichts teilen' },
          };
        }
        throw error;
      }
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('Error sharing site with project:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Teilen mit dem Projekt' } };
    }
  },

  removeSiteGroup: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      if (access.groupId !== null) return NOT_PERSONAL;

      const removed = await removeGroupShare({
        groupId: params.groupId,
        contentType: 'user_sites',
        contentId: params.id,
      });
      if (!removed) return { status: 404 as const, body: { error: 'Freigabe nicht gefunden' } };
      return { status: 204 as const, body: undefined };
    } catch (error) {
      log.error('Error removing site share:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Aufheben der Freigabe' } };
    }
  },

  getSiteLanguages: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      return { status: 200 as const, body: await listSiteLanguages(params.id) };
    } catch (error) {
      log.error('Error in getSiteLanguages:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Sprachen' } };
    }
  },

  updateSiteLanguages: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      await updateSiteLanguages(params.id, body);
      // What was published in the meantime is still untranslated.
      if (body.enabled) await refreshSiteTranslations(params.id, userId);
      return { status: 200 as const, body: await listSiteLanguages(params.id) };
    } catch (error) {
      log.error('Error in updateSiteLanguages:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Speichern der Sprachen' } };
    }
  },

  makeSiteLanguage: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const { enabled, blocked } = await listSiteLanguages(params.id);
      if (!enabled) {
        return {
          status: 409 as const,
          body: { error: 'Schalte Sprachen zuerst in den Einstellungen der Website ein' },
        };
      }
      if (blocked) {
        return { status: 409 as const, body: { error: LANGUAGES_BLOCKED_MESSAGES[blocked] } };
      }
      const started =
        params.language === SITE_EASY_LANGUAGE
          ? await startEasyLanguageDraft(params.id, userId, toEasyLanguage)
          : await startSiteTranslation(params.id, params.language, userId);
      if (!started) {
        return { status: 409 as const, body: { error: 'Diese Fassung entsteht gerade schon' } };
      }
      return { status: 202 as const, body: await listSiteLanguages(params.id) };
    } catch (error) {
      log.error('Error in makeSiteLanguage:', error);
      return {
        status: 500 as const,
        body: { error: 'Die Sprachfassung konnte nicht gestartet werden' },
      };
    }
  },

  deleteSiteLanguage: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      await removeSiteLanguage(params.id, params.language);
      return { status: 200 as const, body: await listSiteLanguages(params.id) };
    } catch (error) {
      log.error('Error in deleteSiteLanguage:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Entfernen der Sprachfassung' } };
    }
  },

  getSiteTranslationTexts: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const texts = await siteTranslationTexts(params.id, params.language);
      if (!texts)
        return { status: 404 as const, body: { error: 'Diese Sprachfassung gibt es nicht mehr' } };
      return { status: 200 as const, body: { texts } };
    } catch (error) {
      log.error('Error in getSiteTranslationTexts:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Übersetzung' } };
    }
  },

  setSiteTranslationText: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const texts = await setSiteTranslationText(params.id, params.language, body.key, body.text);
      if (!texts)
        return { status: 404 as const, body: { error: 'Diese Sprachfassung gibt es nicht mehr' } };
      return { status: 200 as const, body: { texts } };
    } catch (error) {
      log.error('Error in setSiteTranslationText:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Speichern der Übersetzung' } };
    }
  },

  getSiteEasyText: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const text = await siteEasyText(params.id);
      if (!text)
        return { status: 404 as const, body: { error: 'Diese Sprachfassung gibt es nicht mehr' } };
      return { status: 200 as const, body: text };
    } catch (error) {
      log.error('Error in getSiteEasyText:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden des Textes' } };
    }
  },

  setSiteEasyText: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const result = await setSiteEasyText(params.id, body.text, body.publish);
      if (result === 'not_found')
        return { status: 404 as const, body: { error: 'Diese Sprachfassung gibt es nicht mehr' } };
      if (result === 'busy') {
        return { status: 409 as const, body: { error: 'Gerade entsteht ein neuer Entwurf' } };
      }
      return { status: 200 as const, body: result };
    } catch (error) {
      log.error('Error in setSiteEasyText:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Speichern des Textes' } };
    }
  },

  getSiteDomain: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      return { status: 200 as const, body: await getSiteDomain(params.id) };
    } catch (error) {
      log.error('Error loading site domain:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Domain' } };
    }
  },

  setSiteDomain: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const result = await setSiteDomain(params.id, body.hostname);
      if (result.ok) return { status: 200 as const, body: result.response };
      const error = SITE_DOMAIN_MESSAGES[result.reason];
      if (result.reason === 'disabled') return { status: 503 as const, body: { error } };
      if (result.reason === 'taken') return { status: 409 as const, body: { error } };
      return { status: 400 as const, body: { error } };
    } catch (error) {
      log.error('Error setting site domain:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Verbinden der Domain' } };
    }
  },

  checkSiteDomain: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const result = await checkSiteDomain(params.id);
      if (result === 'disabled') {
        return { status: 503 as const, body: { error: SITE_DOMAIN_MESSAGES.disabled } };
      }
      if (result === 'not_found') {
        return { status: 404 as const, body: { error: 'Keine Domain verbunden' } };
      }
      return { status: 200 as const, body: result };
    } catch (error) {
      log.error('Error checking site domain:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Prüfen der Domain' } };
    }
  },

  removeSiteDomain: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      // A domain bought through us is managed by us (we own the zone): disconnecting it would
      // leave a new verification token behind that the zone never gets. Move it away with the
      // auth code instead.
      const current = await getSiteDomain(params.id);
      const purchase = await getDomainPurchase(params.id, userId);
      const managed =
        current.domain !== null &&
        purchase.order !== null &&
        ['paid', 'registering', 'active'].includes(purchase.order.status) &&
        purchase.order.domain === current.domain.hostname;
      if (managed) {
        return {
          status: 409 as const,
          body: {
            error:
              'Diese Domain wurde über uns gekauft und wird von uns verwaltet. Zum Umzug zu einem anderen Anbieter nutze den Umzugscode.',
          },
        };
      }
      if (!(await removeSiteDomain(params.id))) {
        return { status: 404 as const, body: { error: 'Keine Domain verbunden' } };
      }
      return { status: 204 as const, body: undefined };
    } catch (error) {
      log.error('Error removing site domain:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Trennen der Domain' } };
    }
  },

  getSiteChatbot: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return CHATBOT_NOT_AVAILABLE;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      return { status: 200 as const, body: await getSiteChatbot(params.id, userId) };
    } catch (error) {
      log.error('Error loading site chatbot:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden des Chatbots' } };
    }
  },

  setSiteChatbot: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return CHATBOT_NOT_AVAILABLE;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const result = await setSiteChatbot(params.id, userId, body);
      if (!result.ok) return { status: 400 as const, body: { error: result.error } };
      return { status: 200 as const, body: result.response };
    } catch (error) {
      log.error('Error saving site chatbot:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Speichern des Chatbots' } };
    }
  },

  removeSiteChatbot: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return CHATBOT_NOT_AVAILABLE;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      if (!(await removeSiteChatbot(params.id))) {
        return { status: 404 as const, body: { error: 'Kein Chatbot eingerichtet' } };
      }
      return { status: 204 as const, body: undefined };
    } catch (error) {
      log.error('Error removing site chatbot:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Entfernen des Chatbots' } };
    }
  },

  getSiteDomainPurchase: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      return { status: 200 as const, body: await getDomainPurchase(params.id, userId) };
    } catch (error) {
      log.error('Error loading domain purchase:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Bestellung' } };
    }
  },

  searchSiteDomainOffers: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const label = splitDomainLabel(body.name);
      if (!label) {
        return { status: 400 as const, body: { error: SITE_DOMAIN_ORDER_MESSAGES.invalid } };
      }
      const result = await offerDomains(userId, label, await resolvePublishLocale(access));
      if (result.ok) return { status: 200 as const, body: { offers: result.offers } };
      const error = SITE_DOMAIN_ORDER_MESSAGES[result.reason];
      if (result.reason === 'invalid') return { status: 400 as const, body: { error } };
      return { status: 503 as const, body: { error } };
    } catch (error) {
      log.error('Error searching domains:', error);
      return { status: 500 as const, body: { error: 'Fehler bei der Domainsuche' } };
    }
  },

  orderSiteDomain: async ({ req, params, body }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const handle = await siteHandle(params.id);
      if (!handle) return denied('not_found');
      const result = await placeDomainOrder({
        siteId: params.id,
        siteHandle: handle,
        userId,
        domain: body.domain,
        owner: body.owner,
      });
      if (result.ok) {
        return {
          status: 200 as const,
          body: { order: result.order, checkout_url: result.checkoutUrl },
        };
      }
      const error = SITE_DOMAIN_ORDER_MESSAGES[result.reason];
      if (result.reason === 'invalid' || result.reason === 'own') {
        return { status: 400 as const, body: { error } };
      }
      if (
        result.reason === 'disabled' ||
        result.reason === 'registrar_unavailable' ||
        result.reason === 'payment_unavailable'
      ) {
        return { status: 503 as const, body: { error } };
      }
      return { status: 409 as const, body: { error } };
    } catch (error) {
      log.error('Error ordering domain:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Bestellen der Domain' } };
    }
  },

  renewSiteDomain: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const result = await renewDomain(params.id);
      if (result.ok) return { status: 200 as const, body: { checkout_url: result.checkoutUrl } };
      const error = SITE_DOMAIN_ORDER_MESSAGES[result.reason];
      if (result.reason === 'disabled' || result.reason === 'payment_unavailable') {
        return { status: 503 as const, body: { error } };
      }
      return { status: 409 as const, body: { error } };
    } catch (error) {
      log.error('Error renewing domain:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Verlängern der Domain' } };
    }
  },

  getSiteDomainAuthCode: async ({ req, params }) => {
    try {
      const userId = getUserId(req);
      if (!userId) return UNAUTHENTICATED;
      const access = await requireSiteRole(params.id, userId, 'admin');
      if (typeof access === 'string') return denied(access);
      const result = await domainAuthCode(params.id);
      if (result.ok) return { status: 200 as const, body: { auth_code: result.authCode } };
      const error = SITE_DOMAIN_ORDER_MESSAGES[result.reason];
      if (result.reason === 'no_domain') return { status: 409 as const, body: { error } };
      return { status: 503 as const, body: { error } };
    } catch (error) {
      log.error('Error creating domain auth code:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Abrufen des Umzugscodes' } };
    }
  },
});

export function mountSitesContractRouter(app: Application): void {
  createExpressEndpoints(sitesContract, sitesContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'sitesContract'),
  });
}
