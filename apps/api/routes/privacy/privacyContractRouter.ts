/**
 * ts-rest contract router for "Deine Daten" in the Datenschutz settings
 * (`/api/privacy`). The user is always the authenticated one; auth and the
 * limiters sit on the prefix in routes.ts because createExpressEndpoints
 * registers the handlers straight on `app`.
 */
import { Readable } from 'node:stream';

import { privacyContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  deleteChatAttachment,
  listChatAttachments,
} from '../../services/privacy/chatAttachments.js';
import {
  buildExportZip,
  collectExportData,
  DataExportTooLargeError,
} from '../../services/privacy/dataExport.js';
import { listSharedContent } from '../../services/privacy/shareInventory.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { setContentDisposition } from '../../utils/http/contentDisposition.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('privacyContractRouter');

const s = initServer();

export const privacyContractRouter = s.router(privacyContract, {
  listShares: async (args) => {
    try {
      const body = await listSharedContent(getAuthedUser(args.req).id);
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[privacyContract.listShares] Error:', error);
      return {
        status: 500 as const,
        body: { message: 'Deine Freigaben konnten nicht geladen werden.' },
      };
    }
  },

  listAttachments: async (args) => {
    try {
      const attachments = await listChatAttachments(getAuthedUser(args.req).id);
      return { status: 200 as const, body: { attachments } };
    } catch (error) {
      log.error('[privacyContract.listAttachments] Error:', error);
      return {
        status: 500 as const,
        body: { message: 'Deine Dateien konnten nicht geladen werden.' },
      };
    }
  },

  deleteAttachment: async (args) => {
    try {
      const deleted = await deleteChatAttachment(getAuthedUser(args.req).id, args.params.id);
      if (!deleted) return { status: 404 as const, body: { message: 'Datei nicht gefunden.' } };
      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      log.error('[privacyContract.deleteAttachment] Error:', error);
      return { status: 500 as const, body: { message: 'Die Datei konnte nicht gelöscht werden.' } };
    }
  },

  exportData: async (args) => {
    try {
      const zip = buildExportZip(await collectExportData(getAuthedUser(args.req).id));
      setContentDisposition(
        args.res,
        `gruenerator-daten-${new Date().toISOString().slice(0, 10)}.zip`
      );
      args.res.setHeader('Content-Type', 'application/zip');
      return { status: 200 as const, body: Readable.from(zip) };
    } catch (error) {
      if (error instanceof DataExportTooLargeError) {
        return {
          status: 413 as const,
          body: {
            message:
              'Deine Daten sind zu umfangreich für einen direkten Download. Schreib uns über den Support, dann stellen wir sie dir zusammen.',
          },
        };
      }
      log.error('[privacyContract.exportData] Error:', error);
      return { status: 500 as const, body: { message: 'Der Export ist fehlgeschlagen.' } };
    }
  },
});

export function mountPrivacyContractRouter(app: Application): void {
  createExpressEndpoints(privacyContract, privacyContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'privacyContract'),
  });
}
