/**
 * ts-rest contract for /api/auth/notebook-collections (CRUD routes).
 *
 * Covers the 10 endpoints in apps/api/routes/notebook/collectionsController.ts.
 * All routes require authentication — auth is enforced at the prefix via
 * `requireAuth` middleware in routes.ts before this contract is mounted.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import { notebookErrorResponseSchema } from '../schemas/notebook.js';
import {
  createCollectionBodySchema,
  updateCollectionBodySchema,
  bulkDeleteBodySchema,
  collectionsListResponseSchema,
  createCollectionResponseSchema,
  updateCollectionResponseSchema,
  syncCollectionResponseSchema,
  searchResultItemSchema,
  simpleSuccessMessageSchema,
  bulkDeleteResponseSchema,
  likeCollectionResponseSchema,
  unlikeCollectionResponseSchema,
  listMyLikedCollectionsResponseSchema,
  resolveCollectionResponseSchema,
  getCollectionResponseSchema,
  reindexDocumentResponseSchema,
  addDocumentsBodySchema,
  addDocumentsResponseSchema,
  attachWolkeBodySchema,
  attachWolkeResponseSchema,
  notebookSourcePrioritySchema,
} from '../schemas/notebookCollections.js';

const c = initContract();

export const notebookCollectionsContract = c.router(
  {
    /**
     * GET /api/auth/notebook-collections/resolve/:slugOrId
     * Resolve a notebook URL fragment (Notion-style slug or UUID) to its
     * canonical ID. Used by NotebookResolver on the frontend to translate
     * pretty URLs into the UUID downstream components already consume.
     *
     * IMPORTANT: this entry must appear BEFORE listCollections in the router
     * object — ts-rest preserves declaration order when building the Express
     * matcher, and the parameterised `/resolve/:slugOrId` path otherwise gets
     * shadowed by other `/:id` routes at the same depth (e.g. /likes,
     * /public). Adding it first means `/resolve/...` always matches first.
     */
    resolveCollection: {
      method: 'GET',
      path: '/api/auth/notebook-collections/resolve/:slugOrId',
      pathParams: z.object({ slugOrId: z.string() }),
      responses: {
        200: resolveCollectionResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Resolve a notebook slug or UUID to its canonical ID',
    },

    /**
     * GET /api/auth/notebook-collections
     * List the authenticated user's notebook collections.
     */
    listCollections: {
      method: 'GET',
      path: '/api/auth/notebook-collections',
      responses: {
        200: collectionsListResponseSchema,
        401: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
        503: notebookErrorResponseSchema,
      },
      summary: 'List user notebook collections',
    },

    /**
     * GET /api/auth/notebook-collections/public
     * List all notebook collections marked is_public=true across all users.
     * Powers the „Öffentlich" section on /notebooks.
     */
    listPublicCollections: {
      method: 'GET',
      path: '/api/auth/notebook-collections/public',
      responses: {
        200: collectionsListResponseSchema,
        401: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'List publicly published notebook collections',
    },

    /**
     * GET /api/auth/notebook-collections/shared
     * Notebooks others shared into a Projekt the caller is a member of.
     * Powers the „Mit dir geteilt" section on /wissen and the chat mention picker.
     */
    listSharedCollections: {
      method: 'GET',
      path: '/api/auth/notebook-collections/shared',
      responses: {
        200: collectionsListResponseSchema,
        401: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'List notebook collections shared with the caller via groups',
    },

    /**
     * POST /api/auth/notebook-collections
     * Create a new notebook collection.
     */
    createCollection: {
      method: 'POST',
      path: '/api/auth/notebook-collections',
      body: createCollectionBodySchema,
      responses: {
        201: createCollectionResponseSchema,
        400: notebookErrorResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Create a new notebook collection',
    },

    /**
     * PUT /api/auth/notebook-collections/:id
     * Update an existing notebook collection.
     */
    updateCollection: {
      method: 'PUT',
      path: '/api/auth/notebook-collections/:id',
      pathParams: z.object({ id: z.string() }),
      body: updateCollectionBodySchema,
      responses: {
        200: updateCollectionResponseSchema,
        400: notebookErrorResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Update a notebook collection',
    },

    /**
     * POST /api/auth/notebook-collections/:id/sync
     * Sync a Wolke-based collection with its current documents.
     */
    syncCollection: {
      method: 'POST',
      path: '/api/auth/notebook-collections/:id/sync',
      pathParams: z.object({ id: z.string() }),
      body: c.noBody(),
      responses: {
        200: syncCollectionResponseSchema,
        400: notebookErrorResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Sync a Wolke-based notebook collection',
    },

    /**
     * GET /api/auth/notebook-collections/:id/search?q=...
     * Search documents within a specific collection.
     * Returns an array (not a wrapped object).
     */
    searchCollection: {
      method: 'GET',
      path: '/api/auth/notebook-collections/:id/search',
      pathParams: z.object({ id: z.string() }),
      query: z.object({ q: z.string() }),
      responses: {
        200: z.array(searchResultItemSchema),
        400: notebookErrorResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Search documents within a notebook collection',
    },

    /**
     * DELETE /api/auth/notebook-collections/bulk
     * Bulk delete notebook collections by ID array.
     * Declared before deleteCollection so the literal `/bulk` segment is
     * registered ahead of the `/:id` matcher (ts-rest registers routes in
     * definition order — see userTemplatesContract).
     */
    bulkDelete: {
      method: 'DELETE',
      path: '/api/auth/notebook-collections/bulk',
      body: bulkDeleteBodySchema,
      responses: {
        200: bulkDeleteResponseSchema,
        400: notebookErrorResponseSchema,
        401: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Bulk delete notebook collections',
    },

    /**
     * DELETE /api/auth/notebook-collections/:id
     * Delete a notebook collection.
     */
    deleteCollection: {
      method: 'DELETE',
      path: '/api/auth/notebook-collections/:id',
      pathParams: z.object({ id: z.string() }),
      body: c.noBody(),
      responses: {
        200: simpleSuccessMessageSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Delete a notebook collection',
    },

    /**
     * DELETE /api/auth/notebook-collections/:id/documents/:documentId
     * Remove a single document from a collection.
     */
    removeDocument: {
      method: 'DELETE',
      path: '/api/auth/notebook-collections/:id/documents/:documentId',
      pathParams: z.object({ id: z.string(), documentId: z.string() }),
      body: c.noBody(),
      responses: {
        200: simpleSuccessMessageSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Remove a document from a notebook collection',
    },

    /**
     * PUT /api/auth/notebook-collections/:id/documents/:documentId/priority
     * Set how authoritative a source is in this notebook (Hoch/Normal/Niedrig).
     */
    setDocumentPriority: {
      method: 'PUT',
      path: '/api/auth/notebook-collections/:id/documents/:documentId/priority',
      pathParams: z.object({ id: z.string(), documentId: z.string() }),
      body: z.object({ priority: notebookSourcePrioritySchema }),
      responses: {
        200: simpleSuccessMessageSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Set the priority of a document within a notebook collection',
    },

    /**
     * POST /api/auth/notebook-collections/:id/documents
     * Append documents to a collection without replacing the existing set.
     */
    addDocuments: {
      method: 'POST',
      path: '/api/auth/notebook-collections/:id/documents',
      pathParams: z.object({ id: z.string() }),
      body: addDocumentsBodySchema,
      responses: {
        200: addDocumentsResponseSchema,
        400: notebookErrorResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Append documents to a notebook collection',
    },

    /**
     * POST /api/auth/notebook-collections/:id/wolke
     * Attach a Wolke folder by share link (or re-sync an attached one) and
     * import a capped first batch right away; the rest is queued as pending.
     */
    attachWolke: {
      method: 'POST',
      path: '/api/auth/notebook-collections/:id/wolke',
      pathParams: z.object({ id: z.string() }),
      body: attachWolkeBodySchema,
      responses: {
        200: attachWolkeResponseSchema,
        400: notebookErrorResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Attach or re-sync a Wolke folder on a notebook',
    },

    /**
     * POST /api/auth/notebook-collections/:id/documents/:documentId/reindex
     * Re-read one source's original (a Wolke file, or a failed upload
     * whose file is still on disk) and index it again under the same
     * document id. 200 with status
     * `unavailable` when no original is reachable.
     */
    reindexDocument: {
      method: 'POST',
      path: '/api/auth/notebook-collections/:id/documents/:documentId/reindex',
      pathParams: z.object({ id: z.string(), documentId: z.string() }),
      body: c.noBody(),
      responses: {
        200: reindexDocumentResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Re-index one notebook source from its original',
    },

    /**
     * GET /api/auth/notebook-collections/likes
     * Return the IDs of public notebooks the authenticated user has liked.
     * Kept separate from listPublicCollections so the public listing stays
     * user-agnostic and cacheable.
     */
    listMyLikedCollections: {
      method: 'GET',
      path: '/api/auth/notebook-collections/likes',
      responses: {
        200: listMyLikedCollectionsResponseSchema,
        401: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: "List the authenticated user's liked notebook IDs",
    },

    /**
     * POST /api/auth/notebook-collections/:id/like
     * Like a public notebook collection. Idempotent; only fresh likes
     * trigger a notification to the notebook owner (and never if owner === self).
     */
    likeCollection: {
      method: 'POST',
      path: '/api/auth/notebook-collections/:id/like',
      pathParams: z.object({ id: z.string() }),
      body: c.noBody(),
      responses: {
        200: likeCollectionResponseSchema,
        401: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Like a public notebook collection',
    },

    /**
     * DELETE /api/auth/notebook-collections/:id/like
     * Remove the authenticated user's like from a notebook collection.
     */
    unlikeCollection: {
      method: 'DELETE',
      path: '/api/auth/notebook-collections/:id/like',
      pathParams: z.object({ id: z.string() }),
      body: c.noBody(),
      responses: {
        200: unlikeCollectionResponseSchema,
        401: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Unlike a notebook collection',
    },

    /**
     * GET /api/auth/notebook-collections/:slugOrId
     * Fetch a single collection by UUID or slug-with-suffix, gated by
     * checkNotebookAccess. Used by DynamicNotebookPage so direct URL access
     * to a notebook shared with `share_mode='authenticated'` works regardless
     * of the audience filter that gates listCollections (audience is a
     * discovery-curation hint, not an access wall).
     *
     * Declared LAST among GET routes on this prefix so literal-segment paths
     * (`/public`, `/likes`, `/resolve/...`) keep matching first; the
     * `:slugOrId` pattern would otherwise capture them.
     */
    getCollection: {
      method: 'GET',
      path: '/api/auth/notebook-collections/:slugOrId',
      pathParams: z.object({ slugOrId: z.string() }),
      responses: {
        200: getCollectionResponseSchema,
        401: notebookErrorResponseSchema,
        403: notebookErrorResponseSchema,
        404: notebookErrorResponseSchema,
        500: notebookErrorResponseSchema,
      },
      summary: 'Fetch a single notebook collection by UUID or slug',
    },
  },
  { pathPrefix: '' }
);
