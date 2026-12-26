/**
 * ts-rest contract router for presentations (reveal.js decks).
 *
 * Presentations are collaborative_documents rows (subtype 'presentations');
 * CRUD, sharing and permissions run through the polymorphic /api/docs/*
 * endpoints. Deck EDITING is tool-based (the agentic loop's edit_document tool →
 * presentationAiService → `editor_operations` SSE) — this router owns content
 * reads and AI ops.
 */

import { isPresentationBrand, presentationsContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { checkDocumentWriteAccess } from '../../services/docs/documentAccess.js';
import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import { generatePresentationOperations } from './presentationAiService.js';

import type { Application, Request } from 'express';

const log = createLogger('PresentationsContract');
const s = initServer();

// Profil zuerst; bei leerem Profil füllt nur ein AT-Header die Marke, sonst bleibt sie offen.
function requesterBrand(req: Request): string | null {
  if (!CURRENT_PRODUCT.partyMembership) return 'neutral';
  return getAuthedUser(req).locale ?? (extractLocaleFromRequest(req) === 'de-AT' ? 'de-AT' : null);
}

export const presentationsContractRouter = s.router(presentationsContract, {
  getContent: async (args) => {
    try {
      const { id } = args.params;
      const userId = getAuthedUser(args.req).id;

      const { loadPresentationState } =
        await import('../../services/presentations/PresentationGenerationService.js');
      // Access control lives inside the loader (owner / permissions / group
      // share); null covers both not-found and no-access → 404.
      const state = await loadPresentationState(id, userId);
      if (!state) {
        return { status: 404 as const, body: { error: 'Presentation not found' } };
      }
      const requesterLocale = requesterBrand(args.req);

      return {
        status: 200 as const,
        body: {
          id: state.id,
          title: state.title,
          slides: state.slides,
          accentColor: state.accentColor,
          // Legacy decks without a stamped brand render in the requester's CI.
          brand: state.brand ?? (isPresentationBrand(requesterLocale) ? requesterLocale : null),
          showLogo: state.showLogo,
        },
      };
    } catch (error) {
      log.error('[Presentations Contract] Error loading presentation content:', error);
      return {
        status: 500 as const,
        body: {
          error: 'Failed to load presentation content',
          details: error instanceof Error ? error.message : String(error),
        },
      };
    }
  },

  ai: async (args) => {
    try {
      const { id } = args.params;
      const userId = getAuthedUser(args.req).id;
      const { userPrompt, presentationContext, referenceContent, brand } = args.body;

      // Re-enforce write access server-side — never trust the client.
      const canEdit = await checkDocumentWriteAccess(id, userId);
      if (!canEdit) {
        return { status: 403 as const, body: { error: 'No write access to this presentation' } };
      }

      const operations = await generatePresentationOperations({
        userPrompt,
        presentationContext,
        referenceContent: referenceContent ?? null,
        brand: brand ?? requesterBrand(args.req),
      });

      return { status: 200 as const, body: { operations } };
    } catch (error) {
      log.error('[Presentations Contract] Error generating presentation operations:', error);
      return {
        status: 500 as const,
        body: {
          error: 'Failed to generate presentation operations',
          details: error instanceof Error ? error.message : String(error),
        },
      };
    }
  },
});

/** Mount the ts-rest presentations contract router onto an Express app. */
export function mountPresentationsContractRouter(app: Application): void {
  createExpressEndpoints(presentationsContract, presentationsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'presentationsContract'),
  });
}
