/**
 * ts-rest contract router for the person's explicit memory (`/api/memory`).
 *
 * Nine routes: list, export, create, importPreview, importPreviewFromChats, import, update, remove,
 * removeAll. The user is
 * always the authenticated one; auth and the mutation limiter sit on the
 * prefix in routes.ts because createExpressEndpoints registers the handlers
 * straight on `app`.
 *
 * Projekt-Gedächtnis (#5944): the list and the export carry every entry of the
 * person with its `groupId` (the client filters). Writing into a project —
 * creating there, or editing an entry of it — needs an active membership in a
 * live project (`getGroupForMember`); otherwise it is a 404, as if the project
 * did not exist. Deleting one's own entry needs no membership.
 */
import { memoryContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getGroupForMember } from '../../services/groups/groupQueries.js';
import { isMemoryEnabled } from '../../services/memory/chatHistorySource.js';
import { memoryService, MemoryRejectedError } from '../../services/memory/index.js';
import { memoryImport, MemoryImportFailedError } from '../../services/memory/memoryImport.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { setContentDisposition } from '../../utils/http/contentDisposition.js';
import { createLogger } from '../../utils/logger.js';
import { toIsoString } from '../../utils/toIsoString.js';

import type { UserMemoryRow } from '../../database/schema/index.js';
import type { MemoryOrigin, MemorySource, UserMemory } from '@gruenerator/contracts';
import type { Application } from 'express';

const log = createLogger('memoryContractRouter');

/**
 * `source` stays two-valued on the wire because older clients validate it
 * against `['chat','manual']`; `origin` carries the stored value. Drop the
 * projection no earlier than 2027-06-01, once those builds are gone.
 */
const LEGACY_SOURCE: Record<MemoryOrigin, MemorySource> = {
  chat: 'chat',
  manual: 'manual',
  auto: 'chat',
  import: 'manual',
};

function toWire(row: UserMemoryRow): UserMemory {
  return {
    id: row.id,
    kind: row.kind,
    text: row.text,
    source: LEGACY_SOURCE[row.source],
    origin: row.source,
    groupId: row.group_id ?? null,
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

const INTERNAL = { message: 'Das Gedächtnis ist gerade nicht erreichbar.' };
const NOT_FOUND = { message: 'Erinnerung nicht gefunden.' };
const PROJECT_NOT_FOUND = { message: 'Projekt nicht gefunden oder du bist nicht Mitglied.' };

/** True when the person may write into this project's memory right now. */
async function isActiveMember(groupId: string, userId: string): Promise<boolean> {
  return (await getGroupForMember(groupId, userId)) !== null;
}

const s = initServer();

export const memoryContractRouter = s.router(memoryContract, {
  list: async (args) => {
    try {
      const rows = await memoryService.list(getAuthedUser(args.req).id);
      return { status: 200 as const, body: { memories: rows.map(toWire) } };
    } catch (error) {
      log.error('[memoryContract.list] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  export: async (args) => {
    try {
      const rows = await memoryService.list(getAuthedUser(args.req).id);
      const filename = `gruenerator-erinnerungen-${new Date().toISOString().slice(0, 10)}.json`;
      setContentDisposition(args.res, filename);
      return {
        status: 200 as const,
        body: {
          exportedAt: new Date().toISOString(),
          memoryCount: rows.length,
          memories: rows.map(toWire),
        },
      };
    } catch (error) {
      log.error('[memoryContract.export] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  create: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const groupId = args.body.groupId ?? null;
      if (groupId && !(await isActiveMember(groupId, userId))) {
        return { status: 404 as const, body: PROJECT_NOT_FOUND };
      }
      const { row, duplicate } = await memoryService.create({
        userId,
        kind: args.body.kind,
        text: args.body.text,
        source: 'manual',
        threadId: null,
        groupId,
      });
      return { status: 200 as const, body: { memory: toWire(row), duplicate } };
    } catch (error) {
      if (error instanceof MemoryRejectedError) {
        return { status: 400 as const, body: { message: error.userMessage } };
      }
      log.error('[memoryContract.create] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  importPreview: async (args) => {
    try {
      const body = await memoryImport.preview(getAuthedUser(args.req).id, args.body.text);
      return { status: 200 as const, body };
    } catch (error) {
      if (error instanceof MemoryImportFailedError) {
        log.warn(`[memoryContract.importPreview] model failed: ${error.message}`);
        return {
          status: 502 as const,
          body: {
            message:
              'Der Text konnte gerade nicht ausgewertet werden. Versuch es gleich noch einmal.',
          },
        };
      }
      log.error('[memoryContract.importPreview] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  importPreviewFromChats: async (args) => {
    const userId = getAuthedUser(args.req).id;
    try {
      if (!(await isMemoryEnabled(userId))) {
        return {
          status: 403 as const,
          body: {
            message:
              'Das Gedächtnis ist ausgeschaltet. Schalte es in den Einstellungen ein, um aus deinen Chats zu lernen.',
          },
        };
      }
      const body = await memoryImport.previewFromChats(userId);
      return { status: 200 as const, body };
    } catch (error) {
      if (error instanceof MemoryImportFailedError) {
        log.warn(`[memoryContract.importPreviewFromChats] model failed: ${error.message}`);
        return {
          status: 502 as const,
          body: {
            message:
              'Deine Chats konnten gerade nicht ausgewertet werden. Versuch es gleich noch einmal.',
          },
        };
      }
      log.error('[memoryContract.importPreviewFromChats] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  import: async (args) => {
    try {
      const body = await memoryImport.importEntries(getAuthedUser(args.req).id, args.body.entries);
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[memoryContract.import] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  update: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const existing = (await memoryService.list(userId)).find((r) => r.id === args.params.id);
      if (!existing) return { status: 404 as const, body: NOT_FOUND };
      if (existing.group_id && !(await isActiveMember(existing.group_id, userId))) {
        return { status: 404 as const, body: NOT_FOUND };
      }
      const row = await memoryService.update(userId, args.params.id, args.body.text, 'manual');
      if (!row) return { status: 404 as const, body: NOT_FOUND };
      return { status: 200 as const, body: { memory: toWire(row), duplicate: false } };
    } catch (error) {
      if (error instanceof MemoryRejectedError) {
        return { status: 400 as const, body: { message: error.userMessage } };
      }
      log.error('[memoryContract.update] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  remove: async (args) => {
    try {
      const row = await memoryService.remove(getAuthedUser(args.req).id, args.params.id);
      if (!row) return { status: 404 as const, body: NOT_FOUND };
      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      log.error('[memoryContract.remove] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  removeAll: async (args) => {
    try {
      await memoryService.removeAll(getAuthedUser(args.req).id);
      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      log.error('[memoryContract.removeAll] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },
});

export function mountMemoryContractRouter(app: Application): void {
  createExpressEndpoints(memoryContract, memoryContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'memoryContract'),
  });
}
