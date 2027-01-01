/**
 * ts-rest contract for Grünerator Friends (`/api/friends`).
 *
 * Mirrors apps/api/routes/friends/friendsContractRouter.ts. Auth sits on the
 * prefix in routes.ts, access per friend in the handlers (404 without it); the
 * user is always the authenticated one.
 */
import { initContract } from '@ts-rest/core';

import {
  friendActivityResponseSchema,
  friendErrorResponseSchema,
  friendFeedbackBodySchema,
  friendFeedbackResponseSchema,
  friendInsightsQuerySchema,
  friendInsightsResponseSchema,
  friendLatestResponseSchema,
  friendLvPostsResponseSchema,
  friendOpenedResponseSchema,
  friendParamsSchema,
  friendProjectDefaultsBodySchema,
  friendRunBodySchema,
  friendSharepicsQuerySchema,
  friendSharepicsResponseSchema,
  friendSharepicTrendsQuerySchema,
  friendSharepicTrendsResponseSchema,
  friendSignalBodySchema,
  friendsListQuerySchema,
  friendRunResponseSchema,
  friendSettingsBodySchema,
  friendSettingsResponseSchema,
  friendsListResponseSchema,
  friendThreadResponseSchema,
  friendVisitResponseSchema,
  socialImportBodySchema,
  socialImportParamsSchema,
  socialImportStatusResponseSchema,
  socialImportStatusSchema,
} from '../schemas/friends.js';

const c = initContract();

const errors = {
  401: friendErrorResponseSchema,
  403: friendErrorResponseSchema,
  404: friendErrorResponseSchema,
  500: friendErrorResponseSchema,
} as const;

export const friendsContract = c.router(
  {
    /**
     * The person's friends among `known`, with the thread if one exists yet.
     * Without `known` (shipped app): Soli only, 404 without access to it.
     */
    list: {
      method: 'GET',
      path: '/api/friends',
      query: friendsListQuerySchema,
      responses: { 200: friendsListResponseSchema, ...errors },
      summary: 'List friends',
    },
    /**
     * The person opened the Grünerator: friends with a daily rhythm write now
     * instead of at their chosen hour. Answers after the run.
     */
    visit: {
      method: 'POST',
      path: '/api/friends/visit',
      body: c.noBody(),
      responses: { 200: friendVisitResponseSchema, ...errors },
      summary: 'Visit the friends',
    },
    /** The person's thread with this friend; created with a greeting on first open. */
    thread: {
      method: 'POST',
      path: '/api/friends/:friendId/thread',
      pathParams: friendParamsSchema,
      body: c.noBody(),
      responses: { 200: friendThreadResponseSchema, ...errors },
      summary: 'Ensure the friend thread',
    },
    /** The person has the friend chat on screen: clears the dot and its bell entries. */
    opened: {
      method: 'POST',
      path: '/api/friends/:friendId/opened',
      pathParams: friendParamsSchema,
      body: c.noBody(),
      responses: { 200: friendOpenedResponseSchema, ...errors },
      summary: 'Mark the friend chat as opened',
    },
    /** The last proactive runs: what the friend looked at and why it wrote or stayed silent. */
    activity: {
      method: 'GET',
      path: '/api/friends/:friendId/activity',
      pathParams: friendParamsSchema,
      responses: { 200: friendActivityResponseSchema, ...errors },
      summary: 'Proactive run log',
    },
    /** The last message the friend wrote on its own, for the cards on `/friends`. */
    latest: {
      method: 'GET',
      path: '/api/friends/:friendId/latest',
      pathParams: friendParamsSchema,
      responses: { 200: friendLatestResponseSchema, ...errors },
      summary: 'Last proactive message',
    },
    /** The newest Instagram posts of the person's Landesverband. */
    lvPosts: {
      method: 'GET',
      path: '/api/friends/social/lv-posts',
      responses: { 200: friendLvPostsResponseSchema, ...errors },
      summary: 'Latest Landesverband posts',
    },
    /** Run the proactive check now ("Jetzt nachsehen"). */
    run: {
      method: 'POST',
      path: '/api/friends/:friendId/run',
      pathParams: friendParamsSchema,
      body: friendRunBodySchema,
      responses: { 200: friendRunResponseSchema, 409: friendErrorResponseSchema, ...errors },
      summary: 'Run the proactive check now',
    },
    getSettings: {
      method: 'GET',
      path: '/api/friends/:friendId/settings',
      pathParams: friendParamsSchema,
      responses: { 200: friendSettingsResponseSchema, ...errors },
      summary: 'Read the settings of a friend',
    },
    /** Change any subset of a friend's settings ("Meldet sich von selbst", email, sharepic …). */
    settings: {
      method: 'PUT',
      path: '/api/friends/:friendId/settings',
      pathParams: friendParamsSchema,
      body: friendSettingsBodySchema,
      responses: { 200: friendSettingsResponseSchema, 400: friendErrorResponseSchema, ...errors },
      summary: 'Change the settings of a friend',
    },
    /** A project admin sets what the linked project defines for this friend. */
    projectDefaults: {
      method: 'PUT',
      path: '/api/friends/:friendId/project-defaults',
      pathParams: friendParamsSchema,
      body: friendProjectDefaultsBodySchema,
      responses: { 200: friendSettingsResponseSchema, 400: friendErrorResponseSchema, ...errors },
      summary: 'Change the project defaults of a friend',
    },
    /** 👍/👎 on a message the friend wrote on its own; the next run reads it. */
    feedback: {
      method: 'POST',
      path: '/api/friends/feedback',
      body: friendFeedbackBodySchema,
      responses: { 200: friendFeedbackResponseSchema, ...errors },
      summary: 'Rate a proactive message',
    },
    /** Client signal (copied, opened in editor, downloaded); 204 even when nothing matches. */
    signal: {
      method: 'POST',
      path: '/api/friends/signal',
      body: friendSignalBodySchema,
      responses: { 204: c.noBody(), 400: friendErrorResponseSchema, ...errors },
      summary: 'Record a reaction signal on a proactive suggestion',
    },
    /** Instance admins: reaction rates by kind and topic (floors applied server-side). */
    insights: {
      method: 'GET',
      path: '/api/friends/insights',
      query: friendInsightsQuerySchema,
      responses: { 200: friendInsightsResponseSchema, ...errors },
      summary: 'Reaction rates of the social friend (admin)',
    },
    /** Instance admins: gallery of the sharepics the friend drafted, newest first. */
    sharepics: {
      method: 'GET',
      path: '/api/friends/sharepics',
      query: friendSharepicsQuerySchema,
      responses: { 200: friendSharepicsResponseSchema, ...errors },
      summary: 'Gallery of drafted friend sharepics (admin)',
    },
    /** Instance admins: weekly trends of drafted sharepics by one feature. */
    sharepicTrends: {
      method: 'GET',
      path: '/api/friends/sharepics/trends',
      query: friendSharepicTrendsQuerySchema,
      responses: { 200: friendSharepicTrendsResponseSchema, ...errors },
      summary: 'Trends of drafted friend sharepics (admin)',
    },
    /** What the person imported from their own social media exports. */
    socialImportStatus: {
      method: 'GET',
      path: '/api/friends/social-import',
      responses: { 200: socialImportStatusResponseSchema, ...errors },
      summary: 'Imported own posts per platform',
    },
    /** One batch of own posts from a data export; a post already stored is updated. */
    socialImport: {
      method: 'POST',
      path: '/api/friends/social-import/:platform',
      pathParams: socialImportParamsSchema,
      body: socialImportBodySchema,
      responses: { 200: socialImportStatusSchema, 400: friendErrorResponseSchema, ...errors },
      summary: 'Import own posts from a data export',
    },
    /** Delete every imported post and insight of this platform. */
    deleteSocialImport: {
      method: 'DELETE',
      path: '/api/friends/social-import/:platform',
      pathParams: socialImportParamsSchema,
      body: c.noBody(),
      responses: { 200: socialImportStatusSchema, ...errors },
      summary: 'Delete imported own posts',
    },
  },
  { pathPrefix: '' }
);
