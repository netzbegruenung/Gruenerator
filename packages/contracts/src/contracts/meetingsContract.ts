/**
 * ts-rest contract for meetings. Mounted behind requireAuth and, for now,
 * requireInstanceAdmin. A meeting the person may not see answers 404. The chat
 * answer streams outside this contract (`POST /api/meetings/:id/chat/stream`).
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  createMeetingBodySchema,
  exportMeetingBodySchema,
  MEETING_TITLE_MAX,
  meetingChatMessageSchema,
  meetingErrorSchema,
  meetingListItemSchema,
  meetingProtokollBodySchema,
  meetingReviewChangeSchema,
  meetingReviewStateSchema,
  meetingSchema,
  meetingShareKindSchema,
  meetingSharesSchema,
} from '../schemas/meetings.js';

const c = initContract();

const idParams = z.object({ id: z.guid() });

export const meetingsContract = c.router(
  {
    list: {
      method: 'GET',
      path: '/api/meetings',
      query: z.object({ suche: z.string().max(200).optional() }),
      responses: { 200: z.object({ meetings: z.array(meetingListItemSchema) }) },
      summary: 'Own and shared meetings, newest first',
    },
    /** Queues the evaluation; the same recordingId never makes two meetings. */
    create: {
      method: 'POST',
      path: '/api/meetings',
      body: createMeetingBodySchema,
      responses: {
        202: z.object({ id: z.string(), slugSuffix: z.string() }),
        404: meetingErrorSchema,
      },
      summary: 'Evaluate an uploaded recording',
    },
    /** :ref = slug suffix or raw uuid. 409 while the meeting is not ready. */
    get: {
      method: 'GET',
      path: '/api/meetings/:ref',
      pathParams: z.object({ ref: z.string().min(1).max(200) }),
      responses: { 200: meetingSchema, 404: meetingErrorSchema, 409: meetingErrorSchema },
      summary: 'One finished meeting',
    },
    rename: {
      method: 'PATCH',
      path: '/api/meetings/:id',
      pathParams: idParams,
      body: z.object({ title: z.string().trim().min(1).max(MEETING_TITLE_MAX) }),
      responses: { 200: z.object({ title: z.string() }), 404: meetingErrorSchema },
      summary: 'Rename an own meeting',
    },
    /** Needs the transcript or audio that is still there. */
    retry: {
      method: 'POST',
      path: '/api/meetings/:id/retry',
      pathParams: idParams,
      body: c.noBody(),
      responses: {
        202: z.object({ id: z.string() }),
        404: meetingErrorSchema,
        409: meetingErrorSchema,
      },
      summary: 'Repeat a failed evaluation',
    },
    review: {
      method: 'PATCH',
      path: '/api/meetings/:id/review',
      pathParams: idParams,
      body: meetingReviewChangeSchema,
      responses: {
        200: meetingReviewStateSchema,
        404: meetingErrorSchema,
        409: meetingErrorSchema,
      },
      summary: 'Correct one thing in an own evaluation',
    },
    /** Ends the review and deletes the audio. */
    accept: {
      method: 'POST',
      path: '/api/meetings/:id/accept',
      pathParams: idParams,
      body: c.noBody(),
      responses: { 200: z.object({ success: z.literal(true) }), 404: meetingErrorSchema },
      summary: 'Mark an own meeting as reviewed',
    },
    remove: {
      method: 'DELETE',
      path: '/api/meetings/:id',
      pathParams: idParams,
      body: c.noBody(),
      responses: { 200: z.object({ success: z.literal(true) }), 404: meetingErrorSchema },
      summary: 'Move an own meeting to the Papierkorb',
    },
    listShares: {
      method: 'GET',
      path: '/api/meetings/:id/shares',
      pathParams: idParams,
      responses: { 200: meetingSharesSchema, 404: meetingErrorSchema },
      summary: 'Who can read the meeting, and whom to offer',
    },
    addShare: {
      method: 'POST',
      path: '/api/meetings/:id/shares',
      pathParams: idParams,
      body: z.object({ kind: meetingShareKindSchema, targetId: z.guid() }),
      responses: { 200: z.object({ success: z.literal(true) }), 404: meetingErrorSchema },
      summary: 'Share with a person or a project',
    },
    removeShare: {
      method: 'DELETE',
      path: '/api/meetings/:id/shares/:kind/:targetId',
      pathParams: z.object({ id: z.guid(), kind: meetingShareKindSchema, targetId: z.guid() }),
      body: c.noBody(),
      responses: { 200: z.object({ success: z.literal(true) }), 404: meetingErrorSchema },
      summary: 'Stop sharing',
    },
    boards: {
      method: 'GET',
      path: '/api/meetings/:id/boards',
      pathParams: idParams,
      responses: {
        200: z.object({ boards: z.array(z.object({ id: z.string(), title: z.string() })) }),
        404: meetingErrorSchema,
      },
      summary: 'Boards the tasks can be exported to',
    },
    export: {
      method: 'POST',
      path: '/api/meetings/:id/exports',
      pathParams: idParams,
      body: exportMeetingBodySchema,
      responses: {
        200: z.object({ boardId: z.string(), boardTitle: z.string() }),
        404: meetingErrorSchema,
        /** Exported before and not confirmed. */
        409: meetingErrorSchema.extend({ boardTitle: z.string() }),
        502: meetingErrorSchema,
      },
      summary: 'Write one card per task',
    },
    /** The person's own conversation about this meeting, oldest first. */
    chatHistory: {
      method: 'GET',
      path: '/api/meetings/:id/chat',
      pathParams: idParams,
      responses: {
        200: z.object({ messages: z.array(meetingChatMessageSchema) }),
        404: meetingErrorSchema,
      },
      summary: 'Own chat history of a meeting',
    },
    protokoll: {
      method: 'POST',
      path: '/api/meetings/:id/protokoll',
      pathParams: idParams,
      body: meetingProtokollBodySchema,
      responses: {
        200: z.object({ documentId: z.string() }),
        404: meetingErrorSchema,
        502: meetingErrorSchema,
      },
      summary: 'Write minutes into a new document',
      metadata: { serverTask: true },
    },
  },
  { pathPrefix: '' }
);
