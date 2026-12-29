/**
 * ts-rest contract for GET /api/content.
 *
 * One typed read surface over the user's own content, with the two properties
 * `/api/recent-activity` cannot offer: server-side filtering by kind *before*
 * the limit, and keyset pagination.
 *
 * Additive. `/api/recent-activity`, `/api/share/*` and `/api/media/*` stay live;
 * consumers move over one surface at a time.
 */
import { initContract } from '@ts-rest/core';

import {
  contentQuerySchema,
  contentResponseSchema,
  contentErrorSchema,
  mediathekQuerySchema,
  mediathekResponseSchema,
  officeQuerySchema,
  officeResponseSchema,
  recentsQuerySchema,
  recentsResponseSchema,
} from '../schemas/content.js';

const c = initContract();

export const contentContract = c.router(
  {
    /**
     * GET /api/content?kind=image,video&limit=20&cursor=…
     *
     * Without `kind` all five kinds are merged. With one or more kinds only
     * those are queried, and `limit` applies to the filtered set — so
     * `?kind=video&limit=30` returns 30 reels no matter how many newer
     * documents exist.
     *
     * 400 is returned when the cursor is malformed or was issued for a
     * different `kind` filter; silently paginating across a changed filter
     * would skip and duplicate rows.
     */
    listContent: {
      method: 'GET',
      path: '/api/content',
      query: contentQuerySchema,
      responses: {
        200: contentResponseSchema,
        400: contentErrorSchema,
        500: contentErrorSchema,
      },
      summary: 'List the current user’s content, filterable by kind and paginated',
    },

    listOffice: {
      method: 'GET',
      path: '/api/content/office',
      query: officeQuerySchema,
      responses: {
        200: officeResponseSchema,
        500: contentErrorSchema,
      },
      summary: 'Search and paginate all accessible Office documents and boards',
    },

    /**
     * GET /api/content/mediathek?typ=sharepic&search=…&sort=newest&offset=0
     *
     * The Mediathek page: media files (drafts included), Reels and canvas
     * Sharepics in one list. `/api/media` stays the asset pool the canvas
     * picker and the global search read.
     */
    listMediathek: {
      method: 'GET',
      path: '/api/content/mediathek',
      query: mediathekQuerySchema,
      responses: {
        200: mediathekResponseSchema,
        500: contentErrorSchema,
      },
      summary: 'List everything in the current user’s Mediathek, filterable and paginated',
    },

    /**
     * GET /api/content/recents?typ=board&cursor=…
     *
     * The sidebar's „Zuletzt": title, format and date only, newest first.
     */
    listRecents: {
      method: 'GET',
      path: '/api/content/recents',
      query: recentsQuerySchema,
      responses: {
        200: recentsResponseSchema,
        400: contentErrorSchema,
        500: contentErrorSchema,
      },
      summary: 'List what the current user last worked on, across formats',
    },
  },
  { pathPrefix: '' }
);
