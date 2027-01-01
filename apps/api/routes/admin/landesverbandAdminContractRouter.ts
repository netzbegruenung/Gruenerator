/**
 * ts-rest contract router for the Landesverband-Admin self-service surface.
 * Every handler except `mine` calls `requireLandesverbandAdmin` as its
 * first line, with `landesverbandId` taken from `args.params` (never the
 * body) — and every query that follows reuses that exact value in its own
 * `WHERE landesverband_id = ...` clause. This is the structural guarantee
 * behind scope isolation between Landesverbände.
 */
import { landesverbandAdminContract } from '@gruenerator/contracts';
import { isUserFacingSkill, lvIdForAgentIdentifier } from '@gruenerator/shared/agents';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import {
  listCategoryPriorities,
  setCategoryPriority,
} from '../../services/landesverband/categoryPriorities.js';
import {
  addLandesverbandRecipeShare,
  countLandesverbandRecipeSections,
  getLandesverbandSituation,
  LandesverbandShareForbiddenError,
  listLandesverbandRecipeNotes,
  listLandesverbandRecipeSectionHistory,
  listLandesverbandRecipeSections,
  listLandesverbandRecipeShares,
  listLandesverbandShareCandidates,
  listLandesverbandSpokespeople,
  removeLandesverbandRecipeShare,
  replaceLandesverbandSpokespeople,
  setLandesverbandRecipeNote,
  setLandesverbandRecipeSection,
  updateLandesverbandSituation,
} from '../../services/landesverband/landesverbandContent.js';
import { listLandLevelMembers } from '../../services/landesverband/landLevelMembers.js';
import {
  parseRecipeSections,
  type RecipeSection,
  sectionBaseHash,
} from '../../services/landesverband/recipeSections.js';
import { getHiddenSkillMentions } from '../../services/skills/AdminHiddenSkillsService.js';
import { getInternalSkillPrompt } from '../../services/skills/internalPrompts.js';
import {
  getHiddenSkillMentionsForLandesverband,
  hideSkillForLandesverband,
  unhideSkillForLandesverband,
} from '../../services/skills/LandesverbandHiddenSkillsService.js';
import { PRODUCT_SKILLS } from '../../services/skills/productSkills.js';
import { requireLandesverbandAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('landesverbandAdminContractRouter');

const USER_LIST_LIMIT = 1000;

const FORBIDDEN = {
  status: 403 as const,
  body: { success: false, message: 'Keine Admin-Berechtigung für diesen Landesverband.' },
};

interface MyScopeRow {
  id: string;
  name: string;
  country: 'DE' | 'AT';
  assigned: boolean;
}

const KNOWN_SKILL_MENTIONS = new Set<string>(
  PRODUCT_SKILLS.filter(isUserFacingSkill).map((s) => s.mention)
);

/**
 * Die bearbeitbaren Abschnitte eines Rezepts, das DIESEM Verband gehört —
 * `null`, wenn es nicht seins ist. Allgemeine Rezepte bleiben unberührt:
 * dort ergänzt ein Verband nur über die Vorgaben.
 */
function ownedRecipeSections(
  landesverbandId: string,
  mention: string
): { title: string; sections: RecipeSection[] } | null {
  const skill = PRODUCT_SKILLS.find((s) => s.mention === mention && isUserFacingSkill(s));
  if (!skill || lvIdForAgentIdentifier(skill.identifier) !== landesverbandId) return null;
  const body = getInternalSkillPrompt(skill.mention);
  return { title: skill.title, sections: body ? parseRecipeSections(body) : [] };
}

const NOT_EDITABLE = {
  status: 404 as const,
  body: { success: false, message: 'Dieses Rezept hat keine bearbeitbaren Abschnitte.' },
};

function serverError(message: string) {
  return { status: 500 as const, body: { success: false, message } };
}

interface LandesverbandDetailRow {
  id: string;
  name: string;
  country: 'DE' | 'AT';
}

const s = initServer();

export const landesverbandAdminContractRouter = s.router(landesverbandAdminContract, {
  mine: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const postgres = getPostgresInstance();

      if (authedUser.is_admin) {
        const rows = await postgres.query<MyScopeRow>(
          `SELECT l.id, l.name, l.country,
                  EXISTS (SELECT 1 FROM landesverband_admins a
                           WHERE a.landesverband_id = l.id AND a.user_id = $1) AS assigned
             FROM landesverbaende l
            ORDER BY l.country, l.name`,
          [authedUser.id]
        );
        return { status: 200 as const, body: { success: true, data: rows } };
      }

      const rows = await postgres.query<MyScopeRow>(
        `SELECT l.id, l.name, l.country, TRUE AS assigned
         FROM landesverband_admins a
         JOIN landesverbaende l ON l.id = a.landesverband_id
         WHERE a.user_id = $1
         ORDER BY l.country, l.name`,
        [authedUser.id]
      );
      return { status: 200 as const, body: { success: true, data: rows } };
    } catch (error) {
      log.error('[landesverbandAdminContract.mine] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden der Landesverband-Zuständigkeiten.' },
      };
    }
  },

  get: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }

      const postgres = getPostgresInstance();
      const row = await postgres.queryOne<LandesverbandDetailRow>(
        `SELECT l.id, l.name, l.country FROM landesverbaende l WHERE l.id = $1`,
        [landesverbandId]
      );
      if (!row) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Landesverband nicht gefunden.' },
        };
      }

      return {
        status: 200 as const,
        body: {
          success: true,
          data: {
            id: row.id,
            name: row.name,
            country: row.country,
            memberCount: (await listLandLevelMembers(landesverbandId)).length,
          },
        },
      };
    } catch (error) {
      log.error('[landesverbandAdminContract.get] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden des Landesverbands.' },
      };
    }
  },

  listSkills: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }

      const [globallyHidden, lvHidden, notes, customized] = await Promise.all([
        getHiddenSkillMentions(),
        getHiddenSkillMentionsForLandesverband(landesverbandId),
        listLandesverbandRecipeNotes(landesverbandId),
        countLandesverbandRecipeSections(landesverbandId),
      ]);
      const globallyHiddenSet = new Set(globallyHidden);
      const lvHiddenSet = new Set(lvHidden);

      const data = PRODUCT_SKILLS.filter(isUserFacingSkill).map((skill) => {
        const owned = ownedRecipeSections(landesverbandId, skill.mention);
        return {
          mention: skill.mention,
          title: skill.title,
          skillCategory: skill.skillCategory ?? null,
          hiddenGlobally: globallyHiddenSet.has(skill.mention),
          hiddenForLv: lvHiddenSet.has(skill.mention),
          ownedByLv: owned !== null,
          lvNote: notes.get(skill.mention)?.note ?? null,
          lvNoteAudience: notes.get(skill.mention)?.audience ?? null,
          editableSections: owned?.sections.length ?? 0,
          customizedSections: customized.get(skill.mention) ?? 0,
        };
      });

      return { status: 200 as const, body: { success: true, data } };
    } catch (error) {
      log.error('[landesverbandAdminContract.listSkills] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden der Rezepte.' },
      };
    }
  },

  setSkillHidden: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId, mention } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }

      if (args.body.hidden) {
        await hideSkillForLandesverband(landesverbandId, mention, authedUser.id);
      } else {
        await unhideSkillForLandesverband(landesverbandId, mention);
      }

      log.info(
        `[landesverbandAdminContract] ${mention} ${args.body.hidden ? 'hidden' : 'unhidden'} for ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[landesverbandAdminContract.setSkillHidden] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Ändern der Rezept-Sichtbarkeit.' },
      };
    }
  },

  listUsers: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }

      const rows = (await listLandLevelMembers(landesverbandId)).slice(0, USER_LIST_LIMIT);

      return {
        status: 200 as const,
        body: {
          success: true,
          data: rows.map((row) => ({
            id: row.id,
            displayName: row.display_name,
            email: row.email,
            joinedAt: row.created_at,
            emailVerified: row.email_verified,
          })),
        },
      };
    } catch (error) {
      log.error('[landesverbandAdminContract.listUsers] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: 'Fehler beim Laden der Mitgliederliste.' },
      };
    }
  },

  getContent: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      const [situation, spokespeople] = await Promise.all([
        getLandesverbandSituation(landesverbandId),
        listLandesverbandSpokespeople(landesverbandId),
      ]);
      if (!situation) {
        return {
          status: 403 as const,
          body: { success: false, message: 'Landesverband nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: { success: true, data: { situation, spokespeople } } };
    } catch (error) {
      log.error('[landesverbandAdminContract.getContent] Error:', error);
      return serverError('Fehler beim Laden der Landesverbands-Angaben.');
    }
  },

  updateSituation: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      await updateLandesverbandSituation(landesverbandId, {
        headOfGovernment: args.body.headOfGovernment || null,
        coalition: args.body.coalition || null,
        inStateParliament: args.body.inStateParliament,
      });
      log.info(
        `[landesverbandAdminContract] situation updated for ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[landesverbandAdminContract.updateSituation] Error:', error);
      return serverError('Fehler beim Speichern der Lage im Land.');
    }
  },

  listCategoryPriorities: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      const categories = await listCategoryPriorities(landesverbandId);
      return { status: 200 as const, body: { success: true, data: { categories } } };
    } catch (error) {
      log.error('[landesverbandAdminContract.listCategoryPriorities] Error:', error);
      return serverError('Fehler beim Laden der Kategorien.');
    }
  },

  setCategoryPriority: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId, contentType } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      // Nur Kategorien, die im Notebook dieses LV wirklich vorkommen.
      const known = await listCategoryPriorities(landesverbandId);
      if (!known.some((c) => c.contentType === contentType)) {
        return {
          status: 400 as const,
          body: { success: false, message: 'Diese Kategorie gibt es im Notebook nicht.' },
        };
      }
      await setCategoryPriority(landesverbandId, contentType, args.body.priority, authedUser.id);
      log.info(
        `[landesverbandAdminContract] category ${contentType} → ${args.body.priority} for ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[landesverbandAdminContract.setCategoryPriority] Error:', error);
      return serverError('Fehler beim Speichern der Priorität.');
    }
  },

  replaceSpokespeople: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      await replaceLandesverbandSpokespeople(
        landesverbandId,
        args.body.spokespeople.map((p) => ({ ...p, note: p.note || null })),
        authedUser.id
      );
      log.info(
        `[landesverbandAdminContract] ${args.body.spokespeople.length} spokespeople set for ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[landesverbandAdminContract.replaceSpokespeople] Error:', error);
      return serverError('Fehler beim Speichern der Zitatgeber*innen.');
    }
  },

  setRecipeNote: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId, mention } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      // Nur echte Rezepte: eine Notiz zu einer frei erfundenen Mention würde
      // nie geladen, sie läge bloss als Datenmüll herum.
      if (!KNOWN_SKILL_MENTIONS.has(mention)) {
        return {
          status: 403 as const,
          body: { success: false, message: 'Unbekanntes Rezept.' },
        };
      }
      await setLandesverbandRecipeNote(
        landesverbandId,
        mention,
        args.body.note,
        args.body.audience,
        authedUser.id
      );
      log.info(
        `[landesverbandAdminContract] note on ${mention} for ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[landesverbandAdminContract.setRecipeNote] Error:', error);
      return serverError('Fehler beim Speichern der Vorgaben.');
    }
  },

  listRecipeSections: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId, mention } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      const owned = ownedRecipeSections(landesverbandId, mention);
      if (!owned || owned.sections.length === 0) return NOT_EDITABLE;
      const [stored, history] = await Promise.all([
        listLandesverbandRecipeSections(landesverbandId, mention),
        listLandesverbandRecipeSectionHistory(landesverbandId, mention),
      ]);
      const byKey = new Map(stored.map((row) => [row.key, row]));
      const sections = owned.sections.map((section) => {
        const row = byKey.get(section.key);
        return {
          key: section.key,
          title: section.title,
          defaultText: section.defaultText,
          lvText: row?.body ?? null,
          updatedAt: row?.updatedAt ?? null,
          updatedByName: row?.updatedByName ?? null,
          defaultChanged: row ? row.baseHash !== sectionBaseHash(section.defaultText) : false,
        };
      });
      const keys = new Set(owned.sections.map((section) => section.key));
      return {
        status: 200 as const,
        body: {
          success: true,
          data: {
            mention,
            title: owned.title,
            sections,
            // Ein Abschnitt, den die Vorlage nicht mehr kennt, hat keine Stelle mehr.
            history: history.filter((entry) => keys.has(entry.sectionKey)),
          },
        },
      };
    } catch (error) {
      log.error('[landesverbandAdminContract.listRecipeSections] Error:', error);
      return serverError('Fehler beim Laden der Rezept-Abschnitte.');
    }
  },

  setRecipeSection: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId, mention, sectionKey } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      const section = ownedRecipeSections(landesverbandId, mention)?.sections.find(
        (s) => s.key === sectionKey
      );
      if (!section) return NOT_EDITABLE;
      await setLandesverbandRecipeSection({
        landesverbandId,
        mention,
        sectionKey,
        text: args.body.text,
        defaultText: section.defaultText,
        baseHash: sectionBaseHash(section.defaultText),
        updatedBy: authedUser.id,
      });
      log.info(
        `[landesverbandAdminContract] section ${mention}/${sectionKey} ${args.body.text?.trim() ? 'set' : 'reset'} for ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[landesverbandAdminContract.setRecipeSection] Error:', error);
      return serverError('Fehler beim Speichern des Abschnitts.');
    }
  },

  listRecipeShares: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      const [shared, candidates] = await Promise.all([
        listLandesverbandRecipeShares(landesverbandId),
        listLandesverbandShareCandidates(authedUser.id),
      ]);
      return { status: 200 as const, body: { success: true, data: { shared, candidates } } };
    } catch (error) {
      log.error('[landesverbandAdminContract.listRecipeShares] Error:', error);
      return serverError('Fehler beim Laden der geteilten Rezepte.');
    }
  },

  addRecipeShare: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      await addLandesverbandRecipeShare(
        landesverbandId,
        args.body.textFormId,
        authedUser.id,
        args.body.audience
      );
      log.info(
        `[landesverbandAdminContract] recipe ${args.body.textFormId} shared with ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      if (error instanceof LandesverbandShareForbiddenError) {
        return {
          status: 403 as const,
          body: {
            success: false,
            message: 'Dieses Rezept kannst du nicht mit dem Landesverband teilen.',
          },
        };
      }
      log.error('[landesverbandAdminContract.addRecipeShare] Error:', error);
      return serverError('Fehler beim Teilen des Rezepts.');
    }
  },

  removeRecipeShare: async (args) => {
    try {
      const authedUser = getAuthedUser(args.req);
      const { landesverbandId, textFormId } = args.params;
      if (!(await requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email))) {
        return FORBIDDEN;
      }
      await removeLandesverbandRecipeShare(landesverbandId, textFormId);
      log.info(
        `[landesverbandAdminContract] recipe ${textFormId} unshared from ${landesverbandId} by ${authedUser.id}`
      );
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[landesverbandAdminContract.removeRecipeShare] Error:', error);
      return serverError('Fehler beim Zurücknehmen der Freigabe.');
    }
  },
});

export function mountLandesverbandAdminContractRouter(app: Application): void {
  createExpressEndpoints(landesverbandAdminContract, landesverbandAdminContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'landesverbandAdminContract'),
  });
}
