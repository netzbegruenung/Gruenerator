/**
 * ts-rest contract router for canvas-document CRUD.
 *
 * Replaces the legacy Express routers (canvasController.ts + resizeController.ts
 * + cloneController.ts). Covers:
 *   - GET    /api/canvas
 *   - POST   /api/canvas
 *   - POST   /api/canvas/:id/resize
 *   - POST   /api/canvas/:id/clone
 *   - GET    /api/canvas/:id
 *   - PATCH  /api/canvas/:id
 *   - DELETE /api/canvas/:id
 *
 * requireAuth + authenticatedReadLimiter are applied at the /api/canvas prefix
 * in routes.ts (createExpressEndpoints registers handlers directly on the app,
 * so the prefix middleware must run first).
 */

import {
  canvasContract,
  getSharepicTemplateDescriptor,
  parseSharepicChatProps,
  type SharepicUpdatedEvent,
} from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  checkCanvasWriteAccess,
  cloneCanvas,
  createCanvas,
  deleteCanvas,
  formatChangeCrossesCategory,
  getCanvas,
  listCanvases,
  resizeCanvas,
  updateCanvas,
  type CreateCanvasInput,
  type UpdateCanvasInput,
} from '../../services/canvas/canvasRepository.js';
import {
  applyCanvasStatePatch,
  applyDeckChanges,
  getCurrentCanvasState,
  getCanvasSnapshotState,
  getCurrentDeckState,
  seedCanvasPages,
  type CanvasPageDef,
} from '../../services/canvas/canvasStateService.js';
import {
  getCanvasVersion,
  getLatestCanvasVersionNumber,
  insertCanvasVersion,
  listCanvasVersions,
} from '../../services/canvas/canvasVersionRepository.js';
import {
  CanvasDocumentNewerError,
  CanvasDocumentNewerReadError,
  CanvasStateUnwritableError,
} from '../../services/canvas/canvasWriteErrors.js';
import { withRestoredPhotoAlt } from '../../services/canvas/photoAlt.js';
import { redactDocumentForReader } from '../../services/docs/documentAccess.js';
import { CREATE_IN_GROUP_FORBIDDEN, createInGroup } from '../../services/groups/createInGroup.js';
import { GroupShareForbiddenError } from '../../services/groups/groupShareWriter.js';
import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { toUserFacingMessage } from '../../utils/errors/userFacing.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';
import { ThreadId, UserId } from '../../utils/types/branded.js';
import {
  applySharepicOpsToCanvas,
  catchUpStaleCanvas,
  mintCanvasForVariant,
} from '../chat/services/sharepicEditService.js';
import { getThreadAccessLevel } from '../chat/services/threadAccessService.js';
import { formatCategory, getServerFormat } from '../exports/pageConstants.js';

import { checkCanvasEdit } from './services/canvasAiCheck.js';

import type { SSEWriter } from '../chat/services/sseHelpers.js';
import type { Application } from 'express';

const log = createLogger('canvasContractRouter');

const FORMAT_CATEGORY_ERROR =
  'Druckformate und digitale Formate lassen sich nicht ineinander umwandeln.';

const isCanvasPageDefArray = (v: unknown): v is CanvasPageDef[] =>
  Array.isArray(v) &&
  v.every(
    (p) =>
      !!p &&
      typeof p === 'object' &&
      typeof (p as CanvasPageDef).id === 'string' &&
      typeof (p as CanvasPageDef).configId === 'string' &&
      typeof (p as CanvasPageDef).state === 'object'
  );

/**
 * Every page of a canvas with its template, as a copy reads them. A canvas
 * without a page list (a flat, never-paged state) is one page of its own
 * template; its id is the canvas id, which a copy replaces anyway.
 */
async function canvasPageDefs(canvasId: string, templateType: string): Promise<CanvasPageDef[]> {
  const { state } = await getCanvasSnapshotState(canvasId);
  if (isCanvasPageDefArray(state.pages)) {
    return state.pages.map(({ id, configId, state: pageState }) => ({
      id,
      configId,
      state: pageState,
    }));
  }
  return [{ id: canvasId, configId: templateType, state }];
}

/**
 * A write the collab service refused on purpose is not a server failure: the document is newer
 * than the server can write (409) or the value cannot be stored (400). Null for anything else.
 */
function writeRefusalResponse(error: unknown) {
  if (error instanceof CanvasDocumentNewerError) {
    log.warn(`[canvas] write refused for ${error.canvasId}: document is newer`);
    return {
      status: 409 as const,
      body: { error: toUserFacingMessage(error), code: 'CANVAS_DOCUMENT_NEWER' as const },
    };
  }
  if (error instanceof CanvasStateUnwritableError) {
    log.warn(`[canvas] write refused for ${error.canvasId}: value cannot be stored`);
    return {
      status: 400 as const,
      body: { error: toUserFacingMessage(error), code: 'CANVAS_STATE_UNWRITABLE' as const },
    };
  }
  return null;
}

/**
 * A read the collab service refused because the document is newer than the server: 409 with the
 * same code as the write refusal. Null for anything else.
 */
function readRefusalResponse(error: unknown) {
  if (error instanceof CanvasDocumentNewerReadError) {
    log.warn(`[canvas] read refused for ${error.canvasId}: document is newer`);
    return {
      status: 409 as const,
      body: { error: toUserFacingMessage(error), code: 'CANVAS_DOCUMENT_NEWER' as const },
    };
  }
  return null;
}

const s = initServer();

const PRINT_TEMPLATE_TYPES: ReadonlySet<string> = new Set(['freeform', 'freeform-at']);

export const canvasContractRouter = s.router(canvasContract, {
  list: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const canvases = await listCanvases(userId);
      return {
        status: 200 as const,
        body: canvases.map((canvas) => redactDocumentForReader(canvas, userId)),
      };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.list] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to list canvases', details: err.message },
      };
    }
  },

  create: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const b = args.body;
      // An unknown digital id renders as the default; an unknown print id would mint an unusable sheet.
      if (
        b.format !== undefined &&
        formatCategory(b.format) === 'print' &&
        !getServerFormat(b.format)
      ) {
        return { status: 400 as const, body: { error: `Unbekanntes Format '${b.format}'` } };
      }
      if (
        b.format !== undefined &&
        formatCategory(b.format) === 'print' &&
        !PRINT_TEMPLATE_TYPES.has(b.template_type)
      ) {
        return {
          status: 400 as const,
          body: {
            error: `Print-Formate brauchen eine leere Seite, nicht die Vorlage '${b.template_type}'`,
          },
        };
      }
      const input: CreateCanvasInput = {
        template_type: b.template_type,
        ...(b.title !== undefined ? { title: b.title } : {}),
        ...(b.base_template_id !== undefined ? { base_template_id: b.base_template_id } : {}),
        ...(b.initial_state !== undefined ? { initial_state: b.initial_state } : {}),
        ...(b.page_count !== undefined ? { page_count: b.page_count } : {}),
        ...(b.format !== undefined ? { format: b.format } : {}),
      };
      const canvas = b.groupId
        ? await createInGroup({
            userId,
            groupId: b.groupId,
            insert: (query) => createCanvas(userId, input, query),
          })
        : await createCanvas(userId, input);
      // Authoritative server-side page seed — a studio tab opening later must
      // not race its template defaults against another tab (deterministic
      // seed ids make even a double-seed converge, this removes the race
      // entirely). Tolerant of Hocuspocus being down.
      await seedCanvasPages(
        canvas.id,
        b.template_type,
        (b.initial_state ?? {}) as Record<string, unknown>
      );
      return { status: 201 as const, body: canvas };
    } catch (error) {
      if (error instanceof GroupShareForbiddenError) {
        return { status: 403 as const, body: { error: CREATE_IN_GROUP_FORBIDDEN } };
      }
      const err = error as Error;
      log.error('[canvas.create] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to create canvas', details: err.message },
      };
    }
  },

  fromVariant: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { canvasType, initialProps, threadId, variantId } = args.body;
      // The server cannot compose creator sharepics (that needs the canvas
      // editor); the web client sends composed pages. Raw creator props mean an
      // old client bundle.
      if (parseSharepicChatProps(initialProps)) {
        return {
          status: 400 as const,
          body: {
            error:
              'Dieses Sharepic kann diese App-Version noch nicht im Editor öffnen. Aktualisiere die App oder öffne es im Browser.',
          },
        };
      }
      // The contract validates canvasType against the full canonical enum, but
      // only the editable templates have a descriptor to seed template defaults
      // from; freeform pages arrive composed. Reject the rest here rather than
      // minting a defaults-less canvas.
      const freeform =
        canvasType === 'freeform' ||
        canvasType === 'freeform-at' ||
        canvasType === 'freeform-gj' ||
        canvasType === 'freeform-gj-at';
      const composedPages = Array.isArray(initialProps.pages) && initialProps.pages.length > 0;
      if (freeform ? !composedPages : !getSharepicTemplateDescriptor(canvasType)) {
        return {
          status: 400 as const,
          body: { error: `Kein Sharepic-Template für Typ '${canvasType}'` },
        };
      }
      // Binding the canvas to the thread writes into it: only someone who may
      // write the thread binds. A read-only viewer (a read-only group share
      // opens in the live chat on mobile) still gets the variant into the
      // studio, as a canvas of their own that leaves the thread untouched.
      const access = await getThreadAccessLevel(ThreadId(threadId), UserId(userId));
      if (access === 'none') {
        return { status: 404 as const, body: { error: 'Chat nicht gefunden' } };
      }
      const { canvasId, minted } = await mintCanvasForVariant({
        userId,
        threadId,
        variantId,
        canvasType,
        initialProps,
        messageId: null,
        existingCanvasId: null,
        format: args.body.format ?? null,
        title: args.body.title ?? null,
        bindToThread: access === 'write' || access === 'owner',
      });
      // The variant's bound canvas may be behind a quick edit of it (#6572).
      if (!minted && freeform) {
        await catchUpStaleCanvas({
          threadId,
          variantId,
          canvasId,
          userId,
          initialProps,
          format: args.body.format ?? null,
        });
      }
      return { status: 201 as const, body: { canvasId } };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.fromVariant] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to mint canvas from variant', details: err.message },
      };
    }
  },

  generateDeck: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      const { generateCanvasDeck } =
        await import('../../services/presentations/canvasDeckGeneration.js');
      // Profile first; with an empty profile only an AT header picks the Austrian CD.
      const locale =
        (user.locale ?? extractLocaleFromRequest(args.req)) === 'de-AT' ? 'de-AT' : 'de-DE';
      const created = await generateCanvasDeck({
        prompt: args.body.prompt,
        userId: user.id,
        locale,
      });
      if (!created) {
        return { status: 500 as const, body: { error: 'Failed to generate presentation' } };
      }
      const found = await getCanvas(created.documentId, user.id);
      if (found.kind !== 'ok') {
        return { status: 500 as const, body: { error: 'Failed to load the generated canvas' } };
      }
      return { status: 201 as const, body: found.canvas };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.generateDeck] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to generate presentation', details: err.message },
      };
    }
  },

  aiCheck: async (args) => ({
    status: 200 as const,
    body: await checkCanvasEdit(args.body.image, args.body.instruction),
  }),

  resize: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { formatId, title } = args.body;
      if (!getServerFormat(formatId)) {
        return { status: 400 as const, body: { error: `Unbekanntes Format '${formatId}'` } };
      }
      const result = await resizeCanvas(args.params.id, userId, formatId, title);
      if (result.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (result.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }
      if (result.kind === 'category_mismatch') {
        return { status: 400 as const, body: { error: FORMAT_CATEGORY_ERROR } };
      }
      return { status: 201 as const, body: { newCanvasId: result.newCanvasId } };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.resize] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to resize canvas', details: err.message },
      };
    }
  },

  clone: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      // The live state comes from Hocuspocus (the editor's authority), not the `initial_state`
      // mirror, as in the template freeze. `cloneCanvas` checks access first, so it takes a reader
      // instead of the state: nothing is read from Hocuspocus for a canvas the caller may not see.
      const result = await cloneCanvas(args.params.id, userId, getCanvasSnapshotState);
      if (result.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (result.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }
      // The copy gets a Yjs document of its own, seeded like a canvas created from a template.
      await seedCanvasPages(result.newCanvasId, result.templateType, result.seededState);
      return {
        status: 201 as const,
        body:
          result.accessMethod !== undefined
            ? { newCanvasId: result.newCanvasId, accessMethod: result.accessMethod }
            : { newCanvasId: result.newCanvasId },
      };
    } catch (error) {
      const refused = readRefusalResponse(error);
      if (refused) return refused;
      const err = error as Error;
      log.error('[canvas.clone] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to clone canvas', details: err.message },
      };
    }
  },

  getState: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const access = await getCanvas(args.params.id, userId);
      if (access.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (access.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }
      const current = await getCurrentCanvasState(args.params.id);
      const version = await getLatestCanvasVersionNumber(args.params.id);
      // Deck canvases additionally expose their per-slide states.
      const isDeck = !!getSharepicTemplateDescriptor(access.canvas.template_type)?.deck;
      const deckPages = isDeck ? (await getCurrentDeckState(args.params.id)).pages : [];
      // Every page with its template, for copying a design's pages into another one.
      const pageDefs =
        args.query.pages === 'defs'
          ? await canvasPageDefs(args.params.id, access.canvas.template_type)
          : null;
      return {
        status: 200 as const,
        body: {
          state: current.state,
          source: current.source,
          version,
          ...(deckPages.length > 0 ? { pages: deckPages.map((p) => p.state) } : {}),
          ...(pageDefs ? { pageDefs } : {}),
        },
      };
    } catch (error) {
      const refused = readRefusalResponse(error);
      if (refused) return refused;
      const err = error as Error;
      log.error('[canvas.getState] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to fetch canvas state', details: err.message },
      };
    }
  },

  listVersions: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const access = await getCanvas(args.params.id, userId);
      if (access.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (access.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }
      const versions = await listCanvasVersions(args.params.id);
      return { status: 200 as const, body: { versions } };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.listVersions] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to list canvas versions', details: err.message },
      };
    }
  },

  getVersion: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const access = await getCanvas(args.params.id, userId);
      if (access.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (access.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }
      const snapshot = await getCanvasVersion(args.params.id, args.params.version);
      if (!snapshot) {
        return { status: 404 as const, body: { error: 'Version not found' } };
      }
      return { status: 200 as const, body: snapshot };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.getVersion] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to fetch canvas version', details: err.message },
      };
    }
  },

  restoreVersion: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      // Restore mutates the live document, so it requires WRITE access (owner or
      // editor) — not the read access getCanvas grants to viewers of a shared or
      // public canvas.
      const access = await checkCanvasWriteAccess(args.params.id, userId);
      if (access.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (access.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }
      const snapshot = await getCanvasVersion(args.params.id, args.params.version);
      if (!snapshot) {
        return { status: 404 as const, body: { error: 'Version not found' } };
      }
      // Re-apply the snapshot as a forward patch — never rewinds Yjs history.
      // Deck versions ({ pages: [...] }) replace the page set instead.
      const versionPages = (snapshot.state as { pages?: unknown }).pages;
      let restored = snapshot.state;
      if (isCanvasPageDefArray(versionPages) && versionPages.length > 0) {
        await applyDeckChanges(args.params.id, {
          seedPages: versionPages,
          replacePages: versionPages,
          newPages: versionPages,
        });
      } else {
        // A version saved before its photo had a description had none. Without the blank the
        // patch would leave the live text on the restored photo, and the editor takes a remote
        // state as it is (`photoAlt.ts`).
        restored = withRestoredPhotoAlt(snapshot.state);
        await applyCanvasStatePatch(args.params.id, restored, { seedState: restored });
      }
      const newVersion = await insertCanvasVersion({
        canvasId: args.params.id,
        state: restored,
        summary: `Version ${snapshot.version} wiederhergestellt`,
        origin: 'restore',
        userId,
      });
      return { status: 200 as const, body: { version: newVersion, state: restored } };
    } catch (error) {
      const refused = writeRefusalResponse(error);
      if (refused) return refused;
      const err = error as Error;
      log.error('[canvas.restoreVersion] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to restore canvas version', details: err.message },
      };
    }
  },

  get: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const result = await getCanvas(args.params.id, userId, { joinViaLink: true });
      if (result.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (result.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }
      return { status: 200 as const, body: redactDocumentForReader(result.canvas, userId) };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.get] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to fetch canvas', details: err.message },
      };
    }
  },

  update: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const b = args.body;
      const patch: UpdateCanvasInput = {
        ...(b.title !== undefined ? { title: b.title } : {}),
        ...(b.thumbnail_url !== undefined ? { thumbnail_url: b.thumbnail_url } : {}),
        ...(b.page_count !== undefined ? { page_count: b.page_count } : {}),
        ...(b.format !== undefined ? { format: b.format } : {}),
      };
      const result = await updateCanvas(args.params.id, userId, patch);
      if (result.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (result.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Insufficient permissions' } };
      }
      if (result.kind === 'category_mismatch') {
        return { status: 400 as const, body: { error: FORMAT_CATEGORY_ERROR } };
      }
      return { status: 200 as const, body: { message: 'Canvas updated successfully' } };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.update] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to update canvas', details: err.message },
      };
    }
  },

  replacePages: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { pages, format } = args.body;
      const access = await checkCanvasWriteAccess(args.params.id, userId);
      if (access.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (access.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Insufficient permissions' } };
      }
      if (format !== undefined && (await formatChangeCrossesCategory(args.params.id, format))) {
        return { status: 400 as const, body: { error: FORMAT_CATEGORY_ERROR } };
      }
      await applyDeckChanges(args.params.id, {
        seedPages: pages,
        replacePages: pages,
        newPages: pages,
        ...(format !== undefined && { format }),
      });
      if (format !== undefined) await updateCanvas(args.params.id, userId, { format });
      return { status: 200 as const, body: { message: 'Canvas pages replaced successfully' } };
    } catch (error) {
      const refused = writeRefusalResponse(error);
      if (refused) return refused;
      const err = error as Error;
      log.error('[canvas.replacePages] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to replace canvas pages', details: err.message },
      };
    }
  },

  sharepicOps: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { canvasType, operations } = args.body;
      // Same permission as the pages write: the quick edit writes a version.
      const access = await checkCanvasWriteAccess(args.params.id, userId);
      if (access.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (access.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Insufficient permissions' } };
      }
      const found = await getCanvas(args.params.id, userId);
      if (found.kind !== 'ok') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      const descriptor = getSharepicTemplateDescriptor(canvasType);
      if (!descriptor || found.canvas.template_type !== canvasType) {
        return {
          status: 400 as const,
          body: {
            error: `Dieses Sharepic (Typ '${canvasType}') lässt sich hier nicht bearbeiten.`,
          },
        };
      }
      if (descriptor.deck) {
        return {
          status: 422 as const,
          body: {
            error:
              'Folien-Karusselle lassen sich hier nicht direkt bearbeiten. Öffne das Karussell im Studio.',
          },
        };
      }
      // Fresh state: picks up studio edits made since the panel last rendered.
      const current = await getCurrentCanvasState(args.params.id);
      const state = { ...descriptor.defaultState, ...current.state };
      // The core reports through the chat's SSE writer; here only its
      // `sharepic_updated` payload is wanted, as the response body.
      let updated: SharepicUpdatedEvent | null = null;
      const sse = {
        send: (event: string, data: unknown) => {
          if (event === 'sharepic_updated') updated = data as SharepicUpdatedEvent;
        },
      } as unknown as SSEWriter;
      const outcome = await applySharepicOpsToCanvas({
        canvasId: args.params.id,
        // The route knows the canvas, not the chat variant: the caller applies the
        // payload to the variant it holds.
        variantId: '',
        canvasType,
        descriptor,
        state,
        operations,
        summary: 'Schnellbearbeitung',
        userId,
        sse,
        req: args.req,
      });
      if (!outcome.ok) {
        return { status: 422 as const, body: { error: outcome.reason } };
      }
      if (updated === null) {
        log.error('[canvas.sharepicOps] core applied the ops but emitted no sharepic_updated');
        return { status: 500 as const, body: { error: 'Failed to apply sharepic operations' } };
      }
      // The route answers for the canvas: the variant id is the caller's to add.
      const { variantId: _variantId, ...result } = updated as SharepicUpdatedEvent;
      return { status: 200 as const, body: result };
    } catch (error) {
      const refused = writeRefusalResponse(error) ?? readRefusalResponse(error);
      if (refused) return refused;
      const err = error as Error;
      log.error('[canvas.sharepicOps] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to apply sharepic operations', details: err.message },
      };
    }
  },

  remove: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const result = await deleteCanvas(args.params.id, userId);
      if (result.kind === 'not_found') {
        return { status: 404 as const, body: { error: 'Canvas not found' } };
      }
      if (result.kind === 'forbidden') {
        return { status: 403 as const, body: { error: 'Only owners can delete canvases' } };
      }
      return { status: 200 as const, body: { message: 'Canvas deleted successfully' } };
    } catch (error) {
      const err = error as Error;
      log.error('[canvas.remove] Error:', err);
      return {
        status: 500 as const,
        body: { error: 'Failed to delete canvas', details: err.message },
      };
    }
  },
});

/**
 * Mount the canvas CRUD contract router. requireAuth is applied at the
 * /api/canvas prefix.
 */
export function mountCanvasContractRouter(app: Application): void {
  createExpressEndpoints(canvasContract, canvasContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'canvasContract'),
  });
}
