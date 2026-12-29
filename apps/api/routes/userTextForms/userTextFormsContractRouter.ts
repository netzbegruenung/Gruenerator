/**
 * ts-rest contract router for per-user learned writing styles ("Texte anlernen").
 *
 * Covers list / analyze / draft / save / remove, the two discovery feeds
 * (public, mentionable), the group share endpoints (PUT and DELETE
 * /api/text-forms/:mention/share) and the visibility axis
 * (:mention/share, /share/mode, /share/is-public).
 *
 * requireAuth is applied at the /api/text-forms prefix in routes.ts.
 *
 * Jede Route mit `:mention` normalisiert den Pfad-Parameter über
 * `normalizeTextFormMention`. Gespeichert wird die kanonische Mention (das tut
 * `save` über das Urteil), und ein führendes `@`/`/` oder ein zurückgezogenes
 * Kürzel in der URL träfe sonst keine Zeile — die Route antwortete mit 404 auf
 * ein Rezept, das es gibt.
 */

import { userTextFormsContract } from '@gruenerator/contracts';
import { landesverbandIdsForRoles } from '@gruenerator/shared/agents';
import { shareLinkKey } from '@gruenerator/shared/utils';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { loadUserRoles } from '../../services/roles/userRoles.js';
import { PUBLIC_CONTENT_DISABLED } from '../../services/user/personVisibility.js';
import { analyzeTextForm, textFormLabel } from '../../services/user/textFormAnalysisService.js';
import { describeRecipe, draftRecipeSpec } from '../../services/user/textFormDraftService.js';
import { normalizeTextFormMention, resolveTextFormKind } from '../../services/user/textFormKind.js';
import {
  deleteTextForm,
  getTextFormSharing,
  listMentionableTextForms,
  getLinkedTextForm,
  listPublicTextForms,
  listTextForms,
  shareTextFormWithGroup,
  unshareTextFormFromGroup,
  updateTextFormSharing,
  upsertTextForm,
  type TextFormSharingPatch,
} from '../../services/user/textFormRepository.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import { collectTakenMentions, sharingFailure } from './textFormRouterHelpers.js';

import type { Application } from 'express';

const log = createLogger('userTextFormsContractRouter');

/**
 * The settings as they stand AFTER a write — never the request echo: the
 * repository narrows a patch on its own (un-listing when the mode steps down,
 * clearing the attestation when the listing goes), so only a re-read tells the
 * client what actually landed.
 */
async function freshSettingsResponse(userId: string, mention: string) {
  const sharing = await getTextFormSharing(userId, mention);
  if (!sharing) {
    return { status: 404 as const, body: { success: false, message: 'Rezept nicht gefunden.' } };
  }
  return {
    status: 200 as const,
    body: {
      share_mode: sharing.share_mode,
      is_public: sharing.is_public,
      public_ownership: sharing.public_ownership,
    },
  };
}

const s = initServer();

export const userTextFormsContractRouter = s.router(userTextFormsContract, {
  list: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const forms = await listTextForms(userId);
      return { status: 200 as const, body: { success: true, forms } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.list] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  analyze: async (args) => {
    try {
      getAuthedUser(args.req);
      const { textType, title, examples } = args.body;
      // No "one of the two" check: the contract requires `title`, so a label
      // always exists. A 400 here can now only come from Zod.
      const { styleBlock } = await analyzeTextForm(textFormLabel(textType, title), examples);
      return { status: 200 as const, body: { success: true, styleBlock } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.analyze] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  // Kein eigener Rate-Limiter — die Entwurfs-Routen (Agent wie Rezept) teilen
  // sich diese Lücke, sie wird in Issue #3471 verfolgt.
  draft: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const takenMentions = collectTakenMentions(await listTextForms(userId));
      const spec = await draftRecipeSpec({
        messages: [{ role: 'user', content: args.body.description }],
        takenMentions,
      });
      return { status: 200 as const, body: { success: true, spec } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.draft] Error:', err);
      return {
        status: 500 as const,
        body: { success: false, message: 'Entwurf konnte nicht erstellt werden.' },
      };
    }
  },

  describe: async (args) => {
    try {
      getAuthedUser(args.req);
      const description = await describeRecipe(args.body);
      return { status: 200 as const, body: { success: true, description } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.describe] Error:', err);
      return {
        status: 500 as const,
        body: { success: false, message: 'Beschreibung konnte nicht erstellt werden.' },
      };
    }
  },

  listPublic: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      const forms = await listPublicTextForms(user.locale ?? extractLocaleFromRequest(args.req));
      return { status: 200 as const, body: { success: true, forms } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.listPublic] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  listMentionable: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      const forms = await listMentionableTextForms(user.id, undefined, {
        viewerLocale: user.locale ?? extractLocaleFromRequest(args.req),
      });
      return { status: 200 as const, body: { success: true, forms } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.listMentionable] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  resolveLink: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const key = shareLinkKey(args.params.slug);
      const linked = key ? await getLinkedTextForm(key, userId) : null;
      if (!linked) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Rezept nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: { success: true as const, ...linked } };
    } catch (error) {
      log.error('[userTextFormsContract.resolveLink] Error:', error);
      return {
        status: 500 as const,
        body: { success: false, message: toUserFacingMessage(error as Error) },
      };
    }
  },

  save: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      const userId = user.id;
      const body = args.body;

      // Der `kind` einer Speicherung wird abgeleitet, nie geglaubt: `body.kind`
      // geht nur als Wunsch hinein und muss zur Mention passen.
      const verdict = resolveTextFormKind({
        mention: args.params.mention,
        requestedKind: body.kind,
        textType: body.textType,
        existing: (await listTextForms(userId)).some(
          (f) => !f.sharedFromGroup && f.mention === normalizeTextFormMention(args.params.mention)
        ),
        lvIds: landesverbandIdsForRoles(
          await loadUserRoles(userId),
          user.locale ?? extractLocaleFromRequest(args.req)
        ),
      });
      if (!verdict.ok) {
        return { status: verdict.status, body: { success: false, message: verdict.message } };
      }

      const form = await upsertTextForm(userId, {
        kind: verdict.kind,
        textType: verdict.textType,
        // Die normalisierte Mention des Urteils, nicht der rohe Pfad-Parameter.
        mention: verdict.mention,
        title: body.title,
        examples: body.examples,
        styleBlock: body.styleBlock,
        // Durchgereicht, NICHT auf `null` gefaltet: der ausgelieferte Editor
        // sendet die beiden Felder gar nicht mit, und `?? null` löschte sie
        // damit bei jedem Speichern (#3472). Ein `null` im Body leert weiter.
        description: body.description,
        iconKey: body.iconKey,
        category: body.category,
      });
      return { status: 200 as const, body: { success: true, form } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.save] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  remove: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const deleted = await deleteTextForm(userId, normalizeTextFormMention(args.params.mention));
      if (!deleted) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Rezept nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.remove] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  getShareSettings: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const sharing = await getTextFormSharing(
        userId,
        normalizeTextFormMention(args.params.mention)
      );
      if (!sharing) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Rezept nicht gefunden.' },
        };
      }
      return {
        status: 200 as const,
        body: {
          share_mode: sharing.share_mode,
          is_public: sharing.is_public,
          public_ownership: sharing.public_ownership,
        },
      };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.getShareSettings] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  setShareMode: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const mention = normalizeTextFormMention(args.params.mention);
      const current = await getTextFormSharing(userId, mention);
      if (!current) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Rezept nicht gefunden.' },
        };
      }

      // Agentura-Listung sitzt ATOP share_mode='authenticated'. Ein Schritt
      // zurück nimmt sie mit — `applySharingPatch` leitet dieselbe Regel noch
      // einmal ab, hier steht sie, damit der Aufruf für sich lesbar bleibt.
      const patch: TextFormSharingPatch = { share_mode: args.body.mode };
      if (args.body.mode !== 'authenticated' && current.is_public) {
        patch.is_public = false;
        patch.public_ownership = null;
      }

      const failure = sharingFailure(await updateTextFormSharing(userId, mention, patch));
      if (failure) {
        return { status: failure.status, body: { success: false, message: failure.message } };
      }
      return await freshSettingsResponse(userId, mention);
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.setShareMode] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  setIsPublic: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const mention = normalizeTextFormMention(args.params.mention);
      const current = await getTextFormSharing(userId, mention);
      if (!current) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Rezept nicht gefunden.' },
        };
      }

      const { is_public, public_ownership } = args.body;
      if (is_public && !CURRENT_PRODUCT.publicContent) {
        return { status: 403 as const, body: { success: false, message: PUBLIC_CONTENT_DISABLED } };
      }
      if (is_public && current.share_mode !== 'authenticated') {
        return {
          status: 400 as const,
          body: {
            success: false,
            message:
              'Bitte zuerst Sichtbarkeit auf „Mit Anmeldung" setzen, dann im Marktplatz listen.',
          },
        };
      }

      const failure = sharingFailure(
        await updateTextFormSharing(userId, mention, {
          is_public,
          public_ownership: is_public ? public_ownership : null,
        })
      );
      if (failure) {
        return { status: failure.status, body: { success: false, message: failure.message } };
      }
      return await freshSettingsResponse(userId, mention);
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.setIsPublic] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  share: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const shares = await shareTextFormWithGroup(
        userId,
        normalizeTextFormMention(args.params.mention),
        args.body.group_id
      );
      if (shares === null) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Rezept nicht gefunden.' },
        };
      }
      // Ohne Recht im Projekt fügt das Repository still nichts ein und gibt die
      // alte Liste zurück — derselbe Befund wie in `confirmController`.
      if (!shares.some((s) => s.groupId === args.body.group_id)) {
        return {
          status: 403 as const,
          body: { success: false, message: 'Mit diesem Projekt darfst du nicht teilen.' },
        };
      }
      return { status: 200 as const, body: { success: true, sharedWithGroups: shares } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.share] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },

  unshare: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const shares = await unshareTextFormFromGroup(
        userId,
        normalizeTextFormMention(args.params.mention),
        args.body.group_id
      );
      if (shares === null) {
        return {
          status: 404 as const,
          body: { success: false, message: 'Rezept nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: { success: true, sharedWithGroups: shares } };
    } catch (error) {
      const err = error as Error;
      log.error('[userTextFormsContract.unshare] Error:', err);
      return { status: 500 as const, body: { success: false, message: toUserFacingMessage(err) } };
    }
  },
});

/**
 * Mount the ts-rest user-text-forms contract router. Call from routes.ts.
 * requireAuth is applied at the /api/text-forms prefix.
 */
export function mountUserTextFormsContractRouter(app: Application): void {
  createExpressEndpoints(userTextFormsContract, userTextFormsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'userTextFormsContract'),
  });
}
