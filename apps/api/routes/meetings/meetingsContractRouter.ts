/**
 * ts-rest router for meetings. requireAuth and requireInstanceAdmin sit at the
 * `/api/meetings` prefix in routes.ts. Who may see what is decided in
 * services/meetings/meetingAccess.ts; no access answers like „not there“.
 */
import { meetingsContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { listWritableBoards } from '../../services/meetings/meetingBoards.js';
import { loadChat } from '../../services/meetings/meetingChat.js';
import { exportTasks } from '../../services/meetings/meetingExport.js';
import { createMeetingProtokoll } from '../../services/meetings/meetingProtokoll.js';
import {
  acceptMeeting,
  createMeeting,
  getMeeting,
  getMeetingForWork,
  listMeetings,
  renameMeeting,
  retryMeeting,
  reviewMeeting,
  trashMeeting,
} from '../../services/meetings/meetingRepository.js';
import { addShare, listShares, removeShare } from '../../services/meetings/meetingShares.js';
import { getUploadOwner, getUploadStatus } from '../../services/subtitler/tusService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';

import { MEETING_GONE } from './meetingGone.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('meetingsContract');
const s = initServer();

const NOT_FOUND = { status: 404 as const, body: { error: MEETING_GONE } };
const DONE = { status: 200 as const, body: { success: true as const } };

function userIdOf(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

export const meetingsContractRouter = s.router(meetingsContract, {
  list: async ({ req, query }) => ({
    status: 200 as const,
    body: { meetings: await listMeetings(userIdOf(req), query.suche ?? null) },
  }),

  create: async ({ req, body }) => {
    const userId = userIdOf(req);
    if (getUploadOwner(await getUploadStatus(body.uploadId)) !== userId) {
      return {
        status: 404 as const,
        body: { error: 'Der Upload wurde nicht gefunden. Bitte lade die Datei noch einmal hoch.' },
      };
    }
    return { status: 202 as const, body: await createMeeting(userId, body) };
  },

  get: async ({ req, params }) => {
    const meeting = await getMeeting(params.ref, userIdOf(req));
    if (meeting === 'not_ready') {
      return { status: 409 as const, body: { error: 'Das Meeting wird noch ausgewertet.' } };
    }
    return meeting ? { status: 200 as const, body: meeting } : NOT_FOUND;
  },

  rename: async ({ req, params, body }) =>
    (await renameMeeting(params.id, userIdOf(req), body.title))
      ? { status: 200 as const, body: { title: body.title } }
      : NOT_FOUND,

  retry: async ({ req, params }) => {
    const userId = userIdOf(req);
    if (await retryMeeting(params.id, userId)) {
      return { status: 202 as const, body: { id: params.id } };
    }
    return (await getMeeting(params.id, userId))
      ? { status: 409 as const, body: { error: 'Hier gibt es nichts zu wiederholen.' } }
      : NOT_FOUND;
  },

  review: async ({ req, params, body }) => {
    const state = await reviewMeeting(params.id, userIdOf(req), body);
    if (state === 'refused') {
      return {
        status: 409 as const,
        body: { error: 'Das lässt sich nicht speichern. Lade die Seite neu.' },
      };
    }
    return state ? { status: 200 as const, body: state } : NOT_FOUND;
  },

  accept: async ({ req, params }) =>
    (await acceptMeeting(params.id, userIdOf(req))) ? DONE : NOT_FOUND,

  remove: async ({ req, params }) =>
    (await trashMeeting(params.id, userIdOf(req))) ? DONE : NOT_FOUND,

  listShares: async ({ req, params }) => {
    const shares = await listShares(params.id, userIdOf(req));
    return shares ? { status: 200 as const, body: shares } : NOT_FOUND;
  },

  addShare: async ({ req, params, body }) =>
    (await addShare(params.id, body.kind, body.targetId, userIdOf(req))) ? DONE : NOT_FOUND,

  removeShare: async ({ req, params }) =>
    (await removeShare(params.id, params.kind, params.targetId, userIdOf(req))) ? DONE : NOT_FOUND,

  boards: async ({ req, params }) => {
    const userId = userIdOf(req);
    if (!(await getMeetingForWork(params.id, userId))) return NOT_FOUND;
    return { status: 200 as const, body: { boards: await listWritableBoards(userId) } };
  },

  export: async ({ req, params, body }) => {
    const result = await exportTasks(params.id, userIdOf(req), body);
    switch (result.kind) {
      case 'ok':
        return {
          status: 200 as const,
          body: { boardId: result.boardId, boardTitle: result.boardTitle },
        };
      case 'confirm':
        return {
          status: 409 as const,
          body: {
            error: 'Die Aufgaben wurden schon exportiert.',
            boardTitle: result.boardTitle,
          },
        };
      case 'failed':
        return {
          status: 502 as const,
          body: { error: 'Der Export hat nicht geklappt. Bitte versuch es noch einmal.' },
        };
      case 'board_gone':
        return {
          status: 404 as const,
          body: { error: 'In dieses Board kannst du nicht mehr schreiben.' },
        };
      case 'not_found':
        return NOT_FOUND;
    }
  },

  chatHistory: async ({ req, params }) => {
    const userId = userIdOf(req);
    if (!(await getMeetingForWork(params.id, userId))) return NOT_FOUND;
    return { status: 200 as const, body: { messages: await loadChat(params.id, userId) } };
  },

  protokoll: async ({ req, params, body }) => {
    try {
      const doc = await createMeetingProtokoll(params.id, userIdOf(req), body.protokollTyp);
      return doc ? { status: 200 as const, body: doc } : NOT_FOUND;
    } catch (error) {
      reportBackgroundError(error, { job: 'meeting-protokoll', meetingId: params.id });
      return {
        status: 502 as const,
        body: { error: 'Das Protokoll hat nicht geklappt. Bitte versuch es noch einmal.' },
      };
    }
  },
});

export function mountMeetingsContractRouter(app: Application): void {
  createExpressEndpoints(meetingsContract, meetingsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'meetingsContract'),
  });
}
