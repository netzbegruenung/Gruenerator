/**
 * ts-rest contract router for /api/auth/notebook-collections (CRUD routes).
 *
 * Contract-driven router from @ts-rest/express wrapping NotebookQdrantHelper
 * + service calls. Sole handler for these routes (the legacy
 * collectionsController has been removed).
 *
 * ## Authentication
 * All routes require authentication. `requireAuth` middleware is applied at
 * the path prefix in routes.ts before this contract is mounted, so
 * `req.user` is always present. `getUserId()` throws when it is not (safety
 * guard only — should never fire in production).
 */

import {
  NOTEBOOK_MAX_DOCUMENTS,
  notebookCollectionsContract,
  type LinkedDocRef,
  type NotebookSourcePriority,
  type WolkeFolderRef,
  type WordpressSiteRef,
} from '@gruenerator/contracts';
import { extractSlugSuffix, sortByUsage } from '@gruenerator/shared/utils';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isQdrantUnavailableError } from '../../database/services/QdrantService/operations/batchOperations.js';
import { reindexDocument } from '../../services/document-services/DocumentProcessingService/reindex.js';
import { isReindexable } from '../../services/document-services/DocumentProcessingService/reindexOrigin.js';
import { getQdrantDocumentService } from '../../services/document-services/DocumentSearchService/index.js';
import {
  getLikeCountsForEntities,
  getLikedEntityIdsForUser,
  likeEntity,
  unlikeEntity,
} from '../../services/entityLikes/EntityLikesService.js';
import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { summarizeDocumentRows } from '../../services/notebook/corpusState.js';
import { listGroupSharedNotebooksForUser } from '../../services/notebook/groupSharedNotebookListing.js';
import {
  readNotebookWithAccess,
  requireNotebookEdit,
  requireNotebookOwner,
  requireNotebookRead,
} from '../../services/notebook/notebookAccess.js';
import { fetchDocumentMetadata } from '../../services/notebook/notebookSources.js';
import { planNotebookVisibility } from '../../services/notebook/notebookVisibility.js';
import { attachWolkeFolderToNotebook } from '../../services/notebook/notebookWolkeAttach.js';
import { listPublicNotebooksForViewer } from '../../services/notebook/publicNotebookListing.js';
import { createNotification } from '../../services/notifications/NotificationService.js';
import { getUsageMap } from '../../services/usage/ItemUsageService.js';
import { PUBLIC_CONTENT_DISABLED } from '../../services/user/personVisibility.js';
import { getProfileService } from '../../services/user/ProfileService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { NextcloudShareManager } from '../../utils/integrations/nextcloud/index.js';
import { createLogger } from '../../utils/logger.js';
import { fromParam, type DocumentId, type NotebookId } from '../../utils/types/branded.js';

import type { UserProfile } from '../../services/user/types.js';
import type { DocumentRecord, WolkeShareLink } from './types.js';
import type { Application, Request } from 'express';

const log = createLogger('notebookCollectionsContractRouter');

const AI_CONSENT_MISSING = 'Für die KI-Verarbeitung fehlt die Einwilligung nach Art. 9 DSGVO.';

const notebookHelper = new NotebookQdrantHelper();

/**
 * Extract the authenticated user id.
 * The requireAuth middleware in routes.ts ensures req.user is set before
 * this router is reached — this function is a safety guard only.
 */
function getUserId(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) {
    log.error(
      '[notebookCollectionsContract] getUserId called with undefined req.user — middleware bypassed? url=%s',
      req.originalUrl
    );
    throw new Error('Authentication required');
  }
  return user.id;
}

/**
 * Resolve the calling user's locale for audience-filter decisions.
 * Profile first; when the column is unset, the X-User-Locale header decides,
 * then 'de-DE'.
 */
function getUserLocale(req: Request): 'de-DE' | 'de-AT' {
  return extractLocaleFromRequest(req) === 'de-AT' ? 'de-AT' : 'de-DE';
}

// ── Helpers copied from collectionsController ──────────────────────────────

async function resolveWolkeLinksToDocuments(
  userId: string,
  wolkeShareLinkIds: string[]
): Promise<DocumentRecord[]> {
  if (!wolkeShareLinkIds || !Array.isArray(wolkeShareLinkIds) || wolkeShareLinkIds.length === 0) {
    return [];
  }
  const postgres = getPostgresInstance();
  try {
    const documents = await postgres.query<DocumentRecord>(
      `
      SELECT id, title, page_count, created_at, source_type, wolke_share_link_id
      FROM documents
      WHERE user_id = $1
      AND deleted_at IS NULL
      AND source_type = 'wolke'
      AND wolke_share_link_id = ANY($2)
      AND status = 'completed'
      ORDER BY created_at DESC
      `,
      [userId, wolkeShareLinkIds]
    );
    log.debug(
      `[notebookCollectionsContract] Resolved ${wolkeShareLinkIds.length} Wolke links to ${documents.length} documents`
    );
    return documents;
  } catch (error) {
    log.error('[notebookCollectionsContract] Error resolving Wolke links:', error);
    throw new Error('Failed to resolve Wolke links to documents');
  }
}

async function validateWolkeShareLinks(
  _userId: string,
  wolkeShareLinkIds: string[]
): Promise<boolean> {
  if (!wolkeShareLinkIds || !Array.isArray(wolkeShareLinkIds) || wolkeShareLinkIds.length === 0) {
    return true;
  }
  // Validation logic is currently a pass-through (mirrors collectionsController).
  return true;
}

/**
 * Shape of a notebook collection as it comes back from Qdrant before
 * enrichment. Matches the inline type previously duplicated inside
 * listCollections + getCollection handlers.
 */
type NotebookCollectionFromQdrantRaw = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  custom_prompt: string | null;
  selection_mode?: string | undefined;
  wolke_share_link_ids?: string[] | null | undefined;
  auto_sync?: boolean | undefined;
  remove_missing_on_sync?: boolean | undefined;
  created_at: string;
  updated_at: string;
  settings?: Record<string, unknown> | undefined;
  notebook_collection_documents?: Array<{ document_id: string }>;
  is_public?: boolean;
  public_ownership?: 'owner' | 'public_data' | null;
  share_mode?: 'private' | 'groups' | 'authenticated';
  edit_policy?: 'owner_only' | 'group_admins' | 'all_members';
  audience?: 'de-DE' | 'de-AT';
};

/**
 * The notebook↔document links, whether or not the caller loaded them.
 *
 * Only the list getters (`getUserNotebookCollections`, `getNotebookCollectionsByIds`)
 * attach `notebook_collection_documents`; `getNotebookCollection` and
 * `getPublicNotebookCollections` hand back the bare payload, where the field is
 * simply absent. Treating that absence as "no documents" made every
 * single-notebook response report `document_count: 0` and an `empty` readiness
 * — a fully indexed notebook greeted its owner with "hat noch keine Quellen".
 *
 * `undefined` means "not loaded" and is looked up one notebook at a time; an
 * empty array means the caller already looked and found none, and is taken at
 * face value. Callers enriching MANY collections must therefore pre-resolve in
 * bulk (`getCollectionDocumentsForCollections`) rather than leave the field
 * unset — otherwise this fallback fires once per notebook. listCollections
 * gets the field for free from `getUserNotebookCollections`;
 * listPublicCollections pre-loads it; only the single-notebook getCollection
 * actually lands in the lookup below.
 *
 * `null` is the third answer: the lookup itself failed. The helper's own
 * fallback is an empty array, which downstream reads as a notebook that HAS no
 * sources — the same false "hat noch keine Quellen" the fix above removed, just
 * triggered by a Qdrant outage instead of a missing field. Callers must not
 * fold it back into `[]`.
 */
type DocumentLink = { document_id: string; priority?: NotebookSourcePriority | null };

async function resolveCollectionDocumentLinks(collection: {
  id: string;
  notebook_collection_documents?: Array<DocumentLink>;
}): Promise<Array<DocumentLink> | null> {
  if (collection.notebook_collection_documents) return collection.notebook_collection_documents;
  try {
    return await notebookHelper.getCollectionDocuments(collection.id, { rethrow: true });
  } catch {
    // Already logged by the helper.
    return null;
  }
}

/**
 * Enrich a raw Qdrant notebook collection with the derived fields the API
 * contract response expects (documents, wolke_share_links, labels parsed
 * out of settings, etc.). Caller picks `accessSource` based on how the
 * viewer reached the collection.
 *
 * Used by both listCollections (per-entry) and getCollection (one entry).
 */
async function enrichNotebookCollection(
  collection: NotebookCollectionFromQdrantRaw,
  accessSource: 'owned' | 'shared' | 'authenticated'
) {
  const postgres = getPostgresInstance();
  const links = await resolveCollectionDocumentLinks(collection);
  const documentIds = (links ?? []).map((qcd) => qcd.document_id);
  const priorities = new Map((links ?? []).map((qcd) => [qcd.document_id, qcd.priority ?? null]));

  let documents: DocumentRecord[] = [];
  let vectorCounts = new Map<string, number | null>();
  if (documentIds.length > 0) {
    // `status` and the failure reason ride along so the editor can mark
    // unreadable documents on open. `metadata` is read here but never returned:
    // it also holds the on-disk filePath, which has no business leaving the
    // server.
    const rows = await fetchDocumentMetadata(postgres, documentIds);
    // `vector_count` never reaches the client — it only feeds the readiness
    // derivation below, where a `completed` document without vectors has to
    // count as failed rather than ready.
    vectorCounts = new Map(rows.map((row) => [row.id, row.vector_count ?? null]));
    // The shared query reads more columns than this response carries (the
    // chat's source list needs them). Pick the response fields explicitly, in
    // their old order, so the wire shape stays exactly what it was.
    documents = rows.map((row) => {
      const meta = (
        typeof row.metadata === 'string'
          ? (JSON.parse(row.metadata) as Record<string, unknown>)
          : ((row.metadata ?? {}) as Record<string, unknown>)
      ) as { processing_error?: unknown; unread_pages?: unknown };
      return {
        id: row.id,
        title: row.title,
        page_count: row.page_count,
        created_at: row.created_at,
        source_type: row.source_type,
        wolke_share_link_id: row.wolke_share_link_id,
        status: row.status,
        processing_error: typeof meta.processing_error === 'string' ? meta.processing_error : null,
        unread_pages: Array.isArray(meta.unread_pages) ? (meta.unread_pages as number[]) : null,
        reindexable: isReindexable({ ...row, metadata: meta }),
        priority: priorities.get(row.id) ?? null,
      } as DocumentRecord & {
        processing_error: string | null;
        unread_pages: number[] | null;
        reindexable: boolean;
      };
    });
  }

  let wolke_share_links: WolkeShareLink[] = [];
  if (collection.wolke_share_link_ids) {
    try {
      wolke_share_links = collection.wolke_share_link_ids.map((id) => ({ id }));
    } catch (error) {
      log.error('[notebookCollectionsContract] Error fetching Wolke share links:', error);
    }
  }

  const settings = (collection.settings as Record<string, unknown>) || {};
  const labels = Array.isArray(settings.labels) ? (settings.labels as string[]) : [];
  const wolke_folders = Array.isArray(settings.wolke_folders)
    ? (settings.wolke_folders as WolkeFolderRef[])
    : [];
  const linked_docs = Array.isArray(settings.linked_docs)
    ? (settings.linked_docs as LinkedDocRef[])
    : [];
  const wordpress_sites = Array.isArray(settings.wordpress_sites)
    ? (settings.wordpress_sites as WordpressSiteRef[])
    : [];

  // Readiness is derived, never stored: a persisted field would have to travel
  // through updateNotebookCollection's read-modify-write and would drift the
  // way document_count did. The rows are already loaded, so this costs nothing.
  //
  // A failed link lookup (`links === null`) yields null rather than a readiness
  // computed over zero rows: the contract marks the field nullish precisely so
  // "unknown" is sayable, and the client stays quiet instead of telling people
  // their sources are gone.
  const readiness = links
    ? summarizeDocumentRows(
        documents.map((doc) => ({
          id: doc.id,
          title: doc.title ?? null,
          status: doc.status ?? 'completed',
          vector_count: vectorCounts.get(doc.id) ?? null,
        }))
      )
    : null;

  return {
    ...collection,
    documents,
    document_count: documents.length,
    indexing_state: readiness?.state ?? null,
    indexing_counts: readiness?.counts ?? null,
    selection_mode: collection.selection_mode || 'documents',
    wolke_share_links,
    has_wolke_sources: wolke_share_links.length > 0,
    documents_from_wolke: documents.filter((doc) => doc.source_type === 'wolke').length,
    auto_sync: !!collection.auto_sync,
    remove_missing_on_sync: !!collection.remove_missing_on_sync,
    labels,
    wolke_folders,
    linked_docs,
    wordpress_sites,
    is_public: collection.is_public === true,
    public_ownership: collection.public_ownership ?? null,
    access_source: accessSource,
  };
}

/**
 * The caller's "Eigene" list, as `listCollections` returns it. `/auth/init`
 * seeds the web list cache from this too — a second enrichment there drifted
 * (no `indexing_state`, no document `status`) under the same query key (#4146).
 *
 * Strictly the caller's OWN notebooks. Notebooks shared with the user — via a
 * group (share_mode='groups') or link-readable (share_mode='authenticated') —
 * are intentionally NOT listed. They stay reachable by direct link and, when
 * is_public, via the public „Öffentlich" listing (listPublicCollections).
 * Merging shared buckets in let another user's authenticated-shared notebook
 * surface in everyone's "Eigene" list — a privacy leak. Access on direct URL is
 * still governed by checkNotebookAccess, so this only changes discovery.
 */
export async function listOwnedNotebookCollections(userId: string) {
  // The list getter attaches the document links, so enrichment costs one
  // metadata query per notebook and no per-notebook link lookup.
  const owned = (await notebookHelper.getUserNotebookCollections(
    userId
  )) as NotebookCollectionFromQdrantRaw[];

  const transformedData = await Promise.all(
    owned.map((collection) => enrichNotebookCollection(collection, 'owned'))
  );

  // Favourites-first: float most-recently/most-used notebooks to the top,
  // never-used keep their incoming order.
  const usageMap = await getUsageMap(userId, 'notebook');
  return sortByUsage(transformedData, (c) => c.id, usageMap);
}

// ── Contract router ────────────────────────────────────────────────────────

const s = initServer();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A notebook URL segment (UUID, or pretty slug whose 6-char tail is resolved
 * via the payload index) → the collection, read once, if `userId` may read it.
 * Anything else — a system-notebook slug, noise — is a 404.
 */
async function loadReadableCollection(input: string, userId: string | null) {
  const notFound = { status: 404 as const, body: { error: 'Notebook nicht gefunden' } };
  let collectionId: string | null = null;
  let bySlug: Awaited<ReturnType<typeof notebookHelper.getNotebookCollectionBySlugSuffix>> = null;
  if (UUID_RE.test(input)) {
    collectionId = input;
  } else {
    const suffix = extractSlugSuffix(input);
    if (suffix) {
      bySlug = await notebookHelper.getNotebookCollectionBySlugSuffix(suffix);
      collectionId = bySlug?.id ?? null;
    }
  }
  if (!collectionId) return { ok: false as const, denied: notFound };

  const { access, collection } = await readNotebookWithAccess(collectionId, userId, bySlug);
  if (!access.exists || !collection) return { ok: false as const, denied: notFound };
  if (!access.canRead) {
    return {
      ok: false as const,
      denied: { status: 403 as const, body: { error: 'Keine Berechtigung' } },
    };
  }
  return { ok: true as const, access, collection };
}

export const notebookCollectionsContractRouter = s.router(notebookCollectionsContract, {
  resolveCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const input = args.params.slugOrId;

      const found = await loadReadableCollection(input, userId);
      if (!found.ok) return found.denied;
      const { collection } = found;

      return {
        status: 200 as const,
        body: {
          id: collection.id,
          slug_suffix: collection.slug_suffix ?? '',
          name: collection.name,
          share_mode: collection.share_mode ?? null,
        },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.resolveCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  listCollections: async (args) => {
    try {
      const sortedData = await listOwnedNotebookCollections(getUserId(args.req));

      const totalWolkeFolders = sortedData.reduce((acc, c) => acc + c.wolke_folders.length, 0);
      log.debug(
        `[listCollections] returning ${sortedData.length} owned collection(s), ` +
          `${totalWolkeFolders} wolke_folders total`
      );

      return {
        status: 200 as const,
        body: { success: true, collections: sortedData },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.listCollections] Error:', error);
      if (isQdrantUnavailableError(error)) {
        return { status: 503 as const, body: { error: 'vector_store_unavailable' } };
      }
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  listPublicCollections: async (args) => {
    try {
      type NotebookCollectionFromQdrantRaw = {
        id: string;
        user_id: string;
        name: string;
        description: string | null;
        custom_prompt: string | null;
        selection_mode?: string | undefined;
        wolke_share_link_ids?: string[] | null | undefined;
        auto_sync?: boolean | undefined;
        remove_missing_on_sync?: boolean | undefined;
        created_at: string;
        updated_at: string;
        settings?: Record<string, unknown> | undefined;
        notebook_collection_documents?: Array<{ document_id: string }>;
        is_public?: boolean;
        public_ownership?: 'owner' | 'public_data' | null;
        audience?: 'de-DE' | 'de-AT';
      };

      const postgres = getPostgresInstance();
      // Selection (is_public + audience) is shared with the `notebooks` chat
      // tool's scope='basis' — see services/notebook/publicNotebookListing.ts.
      // Only the enrichment below is specific to this contract response.
      const viewerLocale = getUserLocale(args.req);
      const collections = (await listPublicNotebooksForViewer(
        viewerLocale
      )) as NotebookCollectionFromQdrantRaw[];

      const likeCounts = await getLikeCountsForEntities(
        'notebook',
        collections.map((c) => c.id)
      );

      // `getPublicNotebookCollections` returns the bare payload, so none of
      // these carry their document links. Resolving them per entry would put
      // one Qdrant scroll per listed notebook (up to 200) on every page load;
      // one bulk scroll costs a round trip regardless of the page size.
      // Notebooks with no links are absent from the map — `?? []` is the
      // "looked up, found none" answer resolveCollectionDocumentLinks expects.
      const linksByCollection = await notebookHelper.getCollectionDocumentsForCollections(
        collections.map((c) => c.id)
      );

      const userIds = Array.from(new Set(collections.map((c) => c.user_id)));
      const profileRows = userIds.length
        ? await postgres.query<{
            id: string;
            display_name: string | null;
          }>('SELECT id::text AS id, display_name FROM profiles WHERE id::text = ANY($1)', [
            userIds,
          ])
        : [];
      const nameByUserId = new Map(profileRows.map((p) => [p.id, p.display_name] as const));

      const transformedData = await Promise.all(
        collections.map(async (collection) => {
          // The bulk pre-load always supplies an array here, so the lookup
          // branch — and with it the null answer — is unreachable on this path.
          const documentIds = (
            (await resolveCollectionDocumentLinks({
              ...collection,
              notebook_collection_documents:
                collection.notebook_collection_documents ??
                linksByCollection.get(collection.id) ??
                [],
            })) ?? []
          ).map((qcd) => qcd.document_id);

          let documents: DocumentRecord[] = [];
          if (documentIds.length > 0) {
            documents = await postgres.query<DocumentRecord>(
              'SELECT id, title, page_count, created_at, source_type, wolke_share_link_id FROM documents WHERE id = ANY($1) AND deleted_at IS NULL',
              [documentIds]
            );
          }

          const settings = (collection.settings as Record<string, unknown>) || {};
          const labels = Array.isArray(settings.labels) ? (settings.labels as string[]) : [];
          const wolke_folders = Array.isArray(settings.wolke_folders)
            ? (settings.wolke_folders as WolkeFolderRef[])
            : [];
          const linked_docs = Array.isArray(settings.linked_docs)
            ? (settings.linked_docs as LinkedDocRef[])
            : [];
          const wordpress_sites = Array.isArray(settings.wordpress_sites)
            ? (settings.wordpress_sites as WordpressSiteRef[])
            : [];

          return {
            ...collection,
            documents,
            document_count: documents.length,
            selection_mode: collection.selection_mode || 'documents',
            wolke_share_links: [] as WolkeShareLink[],
            has_wolke_sources: false,
            documents_from_wolke: 0,
            auto_sync: !!collection.auto_sync,
            remove_missing_on_sync: !!collection.remove_missing_on_sync,
            labels,
            wolke_folders,
            linked_docs,
            wordpress_sites,
            is_public: collection.is_public === true,
            public_ownership: collection.public_ownership ?? null,
            likes_count: likeCounts.get(collection.id) ?? 0,
            creator_name: nameByUserId.get(collection.user_id) ?? null,
          };
        })
      );

      return {
        status: 200 as const,
        body: { success: true, collections: transformedData },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.listPublicCollections] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  listSharedCollections: async (args) => {
    try {
      const userId = getUserId(args.req);
      const shared = await listGroupSharedNotebooksForUser(userId);
      // getNotebookCollectionsByIds attaches the document links, so the
      // enrichment below never falls into its per-notebook lookup.
      const collections = await Promise.all(
        shared.map(async (c) => ({
          ...(await enrichNotebookCollection(c as NotebookCollectionFromQdrantRaw, 'shared')),
          shared_via_groups: c.shared_via_groups,
        }))
      );
      return { status: 200 as const, body: { success: true, collections } };
    } catch (error) {
      log.error('[notebookCollectionsContract.listSharedCollections] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  createCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const postgres = getPostgresInstance();

      const {
        name,
        description,
        custom_prompt,
        selection_mode: selectionModeRaw,
        document_ids: documentIdsRaw,
        wolke_share_link_ids: wolkeLinkIdsRaw,
        auto_sync,
        remove_missing_on_sync,
        labels,
        is_public,
        wolke_folders: wolkeFoldersRaw,
        linked_docs: linkedDocsRaw,
        wordpress_sites: wordpressSitesRaw,
        audience: audienceRaw,
      } = args.body;
      // Default audience to the creator's locale so an Austrian user creating
      // a notebook ships AT-targeted by default. Caller can override via the
      // share modal (PUT /share/audience) or by sending an explicit value.
      const audience = audienceRaw ?? getUserLocale(args.req);

      const selection_mode = selectionModeRaw ?? 'documents';
      const document_ids = documentIdsRaw ?? [];
      const wolke_share_link_ids = wolkeLinkIdsRaw ?? [];
      const wolke_folders = Array.isArray(wolkeFoldersRaw) ? wolkeFoldersRaw : [];
      const linked_docs = Array.isArray(linkedDocsRaw) ? linkedDocsRaw : [];
      const wordpress_sites = Array.isArray(wordpressSitesRaw) ? wordpressSitesRaw : [];
      log.debug(
        `[createCollection] incoming wolke_folders raw=${typeof wolkeFoldersRaw} array=${Array.isArray(wolkeFoldersRaw)} count=${wolke_folders.length}`
      );

      if (!name || !name.trim()) {
        return { status: 400 as const, body: { error: 'Name is required' } };
      }

      if (Array.isArray(document_ids) && document_ids.length > NOTEBOOK_MAX_DOCUMENTS) {
        return {
          status: 400 as const,
          body: { error: `A notebook can contain at most ${NOTEBOOK_MAX_DOCUMENTS} documents` },
        };
      }

      // New notebooks are always created private (share_mode defaults to
      // 'private' in storeNotebookCollection). A notebook can only be public
      // once it is share_mode='authenticated', which is set afterwards via the
      // share modal (PUT /share). Creating straight to is_public=true would
      // mint an orphan — listed in „Öffentlich" but access-denied for
      // non-owners — the same invariant setShareMode enforces when stepping
      // share_mode down. So reject is_public at create time.
      if (is_public === true && !CURRENT_PRODUCT.publicContent) {
        return { status: 403 as const, body: { error: PUBLIC_CONTENT_DISABLED } };
      }
      if (is_public === true) {
        return {
          status: 400 as const,
          body: {
            error:
              'A notebook cannot be created as public. Create it first, then publish it via the share settings.',
          },
        };
      }

      let allDocumentIds: string[] = [];
      let wolkeDocuments: DocumentRecord[] = [];

      if (selection_mode === 'wolke') {
        if (wolke_share_link_ids.length === 0) {
          return {
            status: 400 as const,
            body: { error: 'At least one Wolke share link must be selected' },
          };
        }

        const hasAccess = await validateWolkeShareLinks(userId, wolke_share_link_ids);
        if (!hasAccess) {
          return {
            status: 403 as const,
            body: { error: 'Access denied to one or more Wolke share links' },
          };
        }

        wolkeDocuments = await resolveWolkeLinksToDocuments(userId, wolke_share_link_ids);
        allDocumentIds = wolkeDocuments.map((doc) => doc.id);

        if (allDocumentIds.length === 0) {
          return {
            status: 400 as const,
            body: {
              error:
                'No documents found in the selected Wolke folders. Please sync the folders first.',
            },
          };
        }
      } else {
        // Ein leeres Notebook ist erlaubt: der Hub legt es beim Klick auf
        // „Neu" an, die Quellen kommen danach über addDocuments/attachWolke.
        const userDocuments = (await postgres.query(
          'SELECT id FROM documents WHERE user_id = $1 AND id = ANY($2) AND deleted_at IS NULL',
          [userId, document_ids]
        )) as Array<{ id: string }>;

        if (userDocuments.length !== document_ids.length) {
          return {
            status: 403 as const,
            body: { error: 'Access denied to one or more documents' },
          };
        }

        allDocumentIds = document_ids;
      }

      const collectionData = {
        user_id: userId,
        name: name.trim(),
        description: description?.trim() ?? null,
        custom_prompt: custom_prompt?.trim() ?? null,
        selection_mode,
        document_count: allDocumentIds.length,
        wolke_share_link_ids: selection_mode === 'wolke' ? wolke_share_link_ids : null,
        auto_sync: selection_mode === 'wolke' ? !!(auto_sync ?? false) : false,
        remove_missing_on_sync:
          selection_mode === 'wolke' ? !!(remove_missing_on_sync ?? false) : false,
        settings: {
          ...(Array.isArray(labels) ? { labels: labels.map((l) => l.trim()).filter(Boolean) } : {}),
          wolke_folders,
          linked_docs,
          wordpress_sites,
        },
        // Always created private; publishing happens later via the share modal
        // (rejected above if is_public was requested at create time).
        is_public: false,
        public_ownership: null,
        audience,
      };

      const result = await notebookHelper.storeNotebookCollection(collectionData);
      const collectionId = result.collection_id;

      try {
        if (allDocumentIds.length > 0) {
          await notebookHelper.addDocumentsToCollection(collectionId, allDocumentIds, userId);
        }
      } catch (docError) {
        log.error(
          '[notebookCollectionsContract.createCollection] Error adding documents:',
          docError
        );
        await notebookHelper.deleteNotebookCollection(collectionId);
        return { status: 500 as const, body: { error: 'Failed to add documents to collection' } };
      }

      return {
        status: 201 as const,
        body: {
          success: true,
          collection: {
            id: collectionId,
            ...collectionData,
            // Minted inside storeNotebookCollection — without passing it back the
            // client has no slug and falls back to the raw UUID URL.
            slug_suffix: result.slug_suffix,
            document_count: allDocumentIds.length,
            documents_from_wolke: selection_mode === 'wolke' ? wolkeDocuments.length : 0,
            wolke_share_links: selection_mode === 'wolke' ? wolke_share_link_ids : [],
            created_at: new Date().toISOString(),
          },
          message: `Notebook collection created successfully with ${allDocumentIds.length} document(s)`,
        },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.createCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  updateCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const postgres = getPostgresInstance();
      const collectionId = fromParam<NotebookId>(args.params.id);

      const {
        name,
        description,
        custom_prompt,
        selection_mode: selectionModeRaw,
        document_ids: documentIdsRaw,
        wolke_share_link_ids: wolkeLinkIdsRaw,
        auto_sync,
        remove_missing_on_sync,
        labels,
        is_public,
        public_ownership,
        wolke_folders: wolkeFoldersRaw,
        linked_docs: linkedDocsRaw,
        wordpress_sites: wordpressSitesRaw,
      } = args.body;

      const selection_mode = selectionModeRaw ?? 'documents';
      // Distinguish a metadata-only edit (document_ids omitted) from an explicit
      // document-set replace (document_ids provided as an array). undefined/null
      // means "leave the existing documents untouched" — see replaceDocuments below.
      const documentsProvided = documentIdsRaw != null;
      const document_ids = documentIdsRaw ?? [];
      const wolke_share_link_ids = wolkeLinkIdsRaw ?? [];

      if (!name || !name.trim()) {
        return { status: 400 as const, body: { error: 'Name is required' } };
      }

      if (Array.isArray(document_ids) && document_ids.length > NOTEBOOK_MAX_DOCUMENTS) {
        return {
          status: 400 as const,
          body: { error: `A notebook can contain at most ${NOTEBOOK_MAX_DOCUMENTS} documents` },
        };
      }

      const guard = await requireNotebookEdit(collectionId, userId);
      if (guard) return guard;

      const existingCollection = await notebookHelper.getNotebookCollection(collectionId);
      if (!existingCollection) {
        return { status: 404 as const, body: { error: 'Notebook collection not found' } };
      }

      if (is_public === true && !CURRENT_PRODUCT.publicContent) {
        return { status: 403 as const, body: { error: PUBLIC_CONTENT_DISABLED } };
      }

      const isOwner = existingCollection.user_id === userId;
      // Keep legacy metadata/full-sync clients on the same listing rules as
      // the sharing routes, and validate before any metadata or document write.
      const visibilityPlan = planNotebookVisibility(
        existingCollection,
        isOwner && typeof is_public === 'boolean'
          ? { is_public, public_ownership: public_ownership ?? null }
          : {}
      );
      if (!visibilityPlan.ok) {
        return { status: 400 as const, body: { error: visibilityPlan.error } };
      }

      let allDocumentIds: string[] = [];
      let wolkeDocuments: DocumentRecord[] = [];

      if (selection_mode === 'wolke') {
        if (wolke_share_link_ids.length === 0) {
          return {
            status: 400 as const,
            body: { error: 'At least one Wolke share link must be selected' },
          };
        }

        const hasAccess = await validateWolkeShareLinks(userId, wolke_share_link_ids);
        if (!hasAccess) {
          return {
            status: 403 as const,
            body: { error: 'Access denied to one or more Wolke share links' },
          };
        }

        wolkeDocuments = await resolveWolkeLinksToDocuments(userId, wolke_share_link_ids);
        allDocumentIds = wolkeDocuments.map((doc) => doc.id);

        if (allDocumentIds.length === 0) {
          return {
            status: 400 as const,
            body: {
              error:
                'No documents found in the selected Wolke folders. Please sync the folders first.',
            },
          };
        }
      } else if (documentsProvided) {
        const userDocuments = (await postgres.query(
          'SELECT id FROM documents WHERE user_id = $1 AND id = ANY($2) AND deleted_at IS NULL',
          [userId, document_ids]
        )) as Array<{ id: string }>;

        if (userDocuments.length !== document_ids.length) {
          return {
            status: 403 as const,
            body: { error: 'Access denied to one or more documents' },
          };
        }

        allDocumentIds = document_ids;
      }

      // Replace document membership only when the caller resolved a concrete set:
      // a Wolke sync, or a documents-mode edit that explicitly sent document_ids.
      // A metadata-only edit (rename, description) leaves the existing docs intact.
      const replaceDocuments = selection_mode === 'wolke' || documentsProvided;

      const updateData: Record<string, unknown> = {
        name: name.trim(),
        description: description?.trim() ?? null,
        custom_prompt: custom_prompt?.trim() ?? null,
        selection_mode,
        wolke_share_link_ids: selection_mode === 'wolke' ? wolke_share_link_ids : null,
      };
      if (replaceDocuments) {
        updateData.document_count = allDocumentIds.length;
      }

      const existingSettings = (existingCollection.settings as Record<string, unknown>) || {};
      const existingWolkeFoldersCount = Array.isArray(existingSettings.wolke_folders)
        ? (existingSettings.wolke_folders as unknown[]).length
        : 0;
      const settingsPatch: Record<string, unknown> = { ...existingSettings };
      let settingsChanged = false;
      if (Array.isArray(labels)) {
        settingsPatch.labels = labels.map((l) => l.trim()).filter(Boolean);
        settingsChanged = true;
      }
      if (Array.isArray(wolkeFoldersRaw)) {
        settingsPatch.wolke_folders = wolkeFoldersRaw;
        settingsChanged = true;
      }
      if (Array.isArray(linkedDocsRaw)) {
        settingsPatch.linked_docs = linkedDocsRaw;
        settingsChanged = true;
      }
      if (Array.isArray(wordpressSitesRaw)) {
        settingsPatch.wordpress_sites = wordpressSitesRaw;
        settingsChanged = true;
      }
      if (settingsChanged) {
        updateData.settings = settingsPatch;
      }
      log.debug(
        `[updateCollection ${collectionId}] incoming wolke_folders raw=${typeof wolkeFoldersRaw} array=${Array.isArray(wolkeFoldersRaw)} count=${Array.isArray(wolkeFoldersRaw) ? wolkeFoldersRaw.length : 0} existing=${existingWolkeFoldersCount} settingsChanged=${settingsChanged}`
      );

      if (selection_mode === 'wolke') {
        if (typeof auto_sync === 'boolean') updateData.auto_sync = auto_sync;
        if (typeof remove_missing_on_sync === 'boolean')
          updateData.remove_missing_on_sync = remove_missing_on_sync;
      } else {
        // wolke_folders model: auto_sync is the hourly-watch toggle, set via the
        // dedicated /auto-sync endpoint. Only honour an explicit value here and
        // otherwise leave it untouched — don't clobber the watch flag on an
        // unrelated edit (rename, label change, etc.).
        if (typeof auto_sync === 'boolean') updateData.auto_sync = auto_sync;
        updateData.remove_missing_on_sync = false;
      }

      Object.assign(updateData, visibilityPlan.updates);

      await notebookHelper.updateNotebookCollection(collectionId, updateData);

      if (replaceDocuments) {
        const existingDocuments = await notebookHelper.getCollectionDocuments(collectionId);
        const existingDocIds = existingDocuments.map((doc) => doc.document_id);

        if (existingDocIds.length > 0) {
          await notebookHelper.removeDocumentsFromCollection(collectionId, existingDocIds);
        }

        if (allDocumentIds.length > 0) {
          await notebookHelper.addDocumentsToCollection(collectionId, allDocumentIds, userId);
          // Löschen und Neuanlegen wirft die Prioritäten weg; was bleibt, bekommt sie zurück.
          const kept = new Set(allDocumentIds);
          for (const doc of existingDocuments) {
            if (doc.priority && kept.has(doc.document_id)) {
              await notebookHelper.setDocumentPriority(collectionId, doc.document_id, doc.priority);
            }
          }
        }
      }

      return {
        status: 200 as const,
        body: {
          success: true,
          message: replaceDocuments
            ? `Notebook collection updated successfully with ${allDocumentIds.length} document(s)`
            : 'Notebook collection updated successfully',
          documents_from_wolke: selection_mode === 'wolke' ? wolkeDocuments.length : 0,
          wolke_share_links: selection_mode === 'wolke' ? wolke_share_link_ids : [],
        },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.updateCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  syncCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);

      const guard = await requireNotebookEdit(collectionId, userId);
      if (guard) return guard;

      const collection = await notebookHelper.getNotebookCollection(collectionId);
      if (!collection) {
        return { status: 404 as const, body: { error: 'Notebook collection not found' } };
      }

      if ((collection.selection_mode || 'documents') !== 'wolke') {
        return {
          status: 400 as const,
          body: { error: 'Sync is only available for Wolke-based collections' },
        };
      }

      const wolkeLinkIds = (collection.wolke_share_link_ids as string[] | null) || [];
      if (!Array.isArray(wolkeLinkIds) || wolkeLinkIds.length === 0) {
        return {
          status: 400 as const,
          body: { error: 'No Wolke share links configured for this collection' },
        };
      }

      const hasAccess = await validateWolkeShareLinks(userId, wolkeLinkIds);
      if (!hasAccess) {
        return {
          status: 403 as const,
          body: { error: 'Access denied to one or more Wolke share links' },
        };
      }

      const wolkeDocuments = await resolveWolkeLinksToDocuments(userId, wolkeLinkIds);
      const currentDocIds = new Set((wolkeDocuments || []).map((d) => d.id));

      const existing = await notebookHelper.getCollectionDocuments(collectionId);
      const existingIds = new Set((existing || []).map((ed) => ed.document_id));

      const docsToAdd = [...currentDocIds].filter((id) => !existingIds.has(id));
      const shouldRemove = !!(collection.remove_missing_on_sync as boolean | undefined);
      const docsToRemove = shouldRemove
        ? [...existingIds].filter((id) => !currentDocIds.has(id))
        : [];

      let addedCount = 0;
      if (docsToAdd.length > 0) {
        await notebookHelper.addDocumentsToCollection(collectionId, docsToAdd, userId);
        addedCount = docsToAdd.length;
      }

      let removedCount = 0;
      if (docsToRemove.length > 0) {
        await notebookHelper.removeDocumentsFromCollection(collectionId, docsToRemove);
        removedCount = docsToRemove.length;
      }

      // Recount from the join collection — arithmetic on the pre-sync snapshot
      // drifts when documents are added/removed concurrently.
      const newTotal = (await notebookHelper.getCollectionDocuments(collectionId)).length;
      await notebookHelper.updateNotebookCollection(collectionId, { document_count: newTotal });

      return {
        status: 200 as const,
        body: {
          success: true,
          message: `Collection synchronized. ${addedCount} added, ${removedCount} removed.`,
          added_count: addedCount,
          removed_count: removedCount,
          total_count: newTotal,
          wolke_share_links: wolkeLinkIds,
        },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.syncCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  searchCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);
      const query = args.query.q.trim();

      if (!query) {
        return {
          status: 400 as const,
          body: { error: 'Query parameter "q" is required' },
        };
      }

      const guard = await requireNotebookRead(collectionId, userId);
      if (guard) return guard;

      const collectionDocs = await notebookHelper.getCollectionDocuments(collectionId);
      const documentIds = collectionDocs.map((d) => d.document_id);

      if (documentIds.length === 0) {
        return { status: 200 as const, body: [] };
      }

      const documentSearchService = getQdrantDocumentService();
      const response = await documentSearchService.search({
        query,
        userId,
        options: { limit: 8, mode: 'hybrid', threshold: 0.2 },
        filters: { documentIds },
      });

      const results = (response.results || []).slice(0, 8).map((r) => ({
        documentId: r.document_id,
        title: r.title || r.source_url || 'Unbekannt',
        excerpt: (r.relevant_content || '').slice(0, 200),
        score: r.similarity_score ?? 0,
      }));

      return { status: 200 as const, body: results };
    } catch (error) {
      log.error('[notebookCollectionsContract.searchCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Search failed' } };
    }
  },

  // Registered before deleteCollection so the literal `/bulk` segment wins
  // over the `/:id` matcher (ts-rest registers routes in object order).
  bulkDelete: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { ids } = args.body;

      if (!Array.isArray(ids) || ids.length === 0) {
        return {
          status: 400 as const,
          body: { error: 'Array of collection IDs is required' },
        };
      }

      if (ids.length > 100) {
        return {
          status: 400 as const,
          body: { error: 'Maximum 100 collections can be deleted at once' },
        };
      }

      const result = await notebookHelper.bulkDeleteCollections(ids, userId);

      const deletedIds = result.results.deleted;
      const failedIds = result.results.failed.map((f: { id: string }) => f.id);

      return {
        status: 200 as const,
        body: {
          success: true,
          message: `Bulk delete completed: ${deletedIds.length} of ${ids.length} Notebook collections deleted successfully`,
          deleted_count: deletedIds.length,
          failed_ids: failedIds,
          total_requested: ids.length,
          deleted_ids: deletedIds,
        },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.bulkDelete] Error:', error);
      const err = error as Error;
      return {
        status: 500 as const,
        body: {
          error:
            toUserFacingMessage(err) || 'Failed to perform bulk delete of Notebook collections',
        },
      };
    }
  },

  deleteCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);

      const guard = await requireNotebookOwner(collectionId, userId);
      if (guard) return guard;

      const result = await notebookHelper.trashNotebookCollection(collectionId);
      if (result === 'not_found') {
        return { status: 404 as const, body: { error: 'Notebook nicht gefunden' } };
      }
      if (result === 'forbidden') {
        return { status: 403 as const, body: { error: 'Nur Eigentümer*in erlaubt' } };
      }

      return {
        status: 200 as const,
        body: { success: true, message: 'Notebook collection deleted successfully' },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.deleteCollection] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to delete Notebook collection' },
      };
    }
  },

  removeDocument: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);
      const documentId = fromParam<DocumentId>(args.params.documentId);

      const guard = await requireNotebookEdit(collectionId, userId);
      if (guard) return guard;

      await notebookHelper.removeDocumentsFromCollection(collectionId, [documentId]);

      const remaining = (await notebookHelper.getCollectionDocuments(collectionId)).length;
      await notebookHelper.updateNotebookCollection(collectionId, { document_count: remaining });

      log.debug(
        `[notebookCollectionsContract] Removed document ${documentId} from collection ${collectionId}`
      );

      return {
        status: 200 as const,
        body: { success: true, message: 'Document removed from collection' },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.removeDocument] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  setDocumentPriority: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);
      const documentId = fromParam<DocumentId>(args.params.documentId);

      const guard = await requireNotebookEdit(collectionId, userId);
      if (guard) return guard;

      if (!(await notebookHelper.isDocumentInCollection(collectionId, documentId))) {
        return { status: 404 as const, body: { error: 'Document not in this notebook' } };
      }

      await notebookHelper.setDocumentPriority(collectionId, documentId, args.body.priority);
      return { status: 200 as const, body: { success: true, message: 'Priority updated' } };
    } catch (error) {
      log.error('[notebookCollectionsContract.setDocumentPriority] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  addDocuments: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);
      const { document_ids, linked_docs } = args.body;

      const guard = await requireNotebookEdit(collectionId, userId);
      if (guard) return guard;

      const collection = await notebookHelper.getNotebookCollection(collectionId);
      if (!collection) {
        return { status: 404 as const, body: { error: 'Notebook collection not found' } };
      }

      const requested = [...new Set(document_ids)];
      const owned = (await getPostgresInstance().query(
        'SELECT id FROM documents WHERE user_id = $1 AND id = ANY($2) AND deleted_at IS NULL',
        [userId, requested]
      )) as Array<{ id: string }>;
      if (owned.length !== requested.length) {
        return { status: 403 as const, body: { error: 'Access denied to one or more documents' } };
      }

      const existing = new Set(
        (await notebookHelper.getCollectionDocuments(collectionId)).map((d) => d.document_id)
      );
      const toAdd = requested.filter((id) => !existing.has(id));
      if (existing.size + toAdd.length > NOTEBOOK_MAX_DOCUMENTS) {
        return {
          status: 400 as const,
          body: { error: `A notebook can contain at most ${NOTEBOOK_MAX_DOCUMENTS} documents` },
        };
      }
      if (toAdd.length > 0) {
        await notebookHelper.addDocumentsToCollection(collectionId, toAdd, userId);
      }

      const documentCount = existing.size + toAdd.length;
      const update: Record<string, unknown> = { document_count: documentCount };
      if (linked_docs && linked_docs.length > 0) {
        const settings = { ...((collection.settings as Record<string, unknown>) || {}) };
        const current = Array.isArray(settings.linked_docs)
          ? (settings.linked_docs as LinkedDocRef[])
          : [];
        const incoming = new Map(linked_docs.map((d) => [d.docId, d]));
        settings.linked_docs = [
          ...current.filter((d) => !incoming.has(d.docId)),
          ...incoming.values(),
        ];
        update.settings = settings;
      }
      await notebookHelper.updateNotebookCollection(collectionId, update);

      return {
        status: 200 as const,
        body: { success: true as const, added: toAdd.length, document_count: documentCount },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.addDocuments] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  attachWolke: async (args) => {
    const userId = getUserId(args.req);
    const collectionId = fromParam<NotebookId>(args.params.id);

    const guard = await requireNotebookEdit(collectionId, userId);
    if (guard) return guard;

    const body = args.body;
    let shareLinkId: string;
    let folderPath: string;
    try {
      if ('url' in body) {
        shareLinkId = (await NextcloudShareManager.findOrSaveShareLink(userId, body.url)).id;
        folderPath = '/';
      } else {
        shareLinkId = body.shareLinkId;
        folderPath = body.folderPath;
      }
    } catch {
      return {
        status: 400 as const,
        body: { error: 'Das sieht nicht nach einem Nextcloud-Freigabelink aus (…/s/…).' },
      };
    }

    try {
      const result = await attachWolkeFolderToNotebook({
        userId,
        collectionId,
        shareLinkId,
        folderPath,
        includeSubfolders: body.includeSubfolders,
      });
      return { status: 200 as const, body: { success: true as const, shareLinkId, ...result } };
    } catch (error) {
      log.error('[notebookCollectionsContract.attachWolke] Error:', error);
      return { status: 500 as const, body: { error: toUserFacingMessage(error) } };
    }
  },

  reindexDocument: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);
      const documentId = fromParam<DocumentId>(args.params.documentId);

      const result = await reindexDocument(documentId, userId, { notebookId: collectionId });
      switch (result.status) {
        case 'not_found':
          return { status: 404 as const, body: { error: 'Quelle nicht gefunden' } };
        case 'forbidden':
          return { status: 403 as const, body: { error: 'Keine Berechtigung' } };
        case 'consent_missing':
          return { status: 403 as const, body: { error: AI_CONSENT_MISSING } };
        case 'queued':
        case 'unavailable':
          return {
            status: 200 as const,
            body: { success: true as const, status: result.status, message: result.message },
          };
      }
    } catch (error) {
      log.error('[notebookCollectionsContract.reindexDocument] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  listMyLikedCollections: async (args) => {
    try {
      const userId = getUserId(args.req);
      const liked_ids = await getLikedEntityIdsForUser({ userId, entityType: 'notebook' });
      return {
        status: 200 as const,
        body: { success: true, liked_ids },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.listMyLikedCollections] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  likeCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);

      const collection = await notebookHelper.getNotebookCollection(collectionId);
      if (!collection || collection.is_public !== true) {
        return { status: 404 as const, body: { error: 'Notebook collection not found' } };
      }

      const result = await likeEntity({ userId, entityType: 'notebook', entityId: collectionId });

      if (result.createdNew && collection.user_id && collection.user_id !== userId) {
        const profile = await getProfileService().getProfileById(userId);
        const likerName = profile?.display_name?.trim() || 'Jemand';
        createNotification({
          userId: collection.user_id,
          type: 'notebook_liked',
          title: `${likerName} mag dein Notebook`,
          body: collection.name ?? null,
          metadata: {
            notebookId: collectionId,
            notebookTitle: collection.name,
            likerId: userId,
            likerName,
          },
          actionUrl: `/notebook/${collectionId}`,
          groupKey: `notebook:${collectionId}:liked`,
        }).catch((err) => {
          log.warn('[notebookCollectionsContract.likeCollection] notification failed', err);
        });
      }

      return {
        status: 200 as const,
        body: { success: true, liked: true, count: result.count },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.likeCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  unlikeCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const collectionId = fromParam<NotebookId>(args.params.id);

      const collection = await notebookHelper.getNotebookCollection(collectionId);
      if (!collection || collection.is_public !== true) {
        return { status: 404 as const, body: { error: 'Notebook collection not found' } };
      }

      const result = await unlikeEntity({ userId, entityType: 'notebook', entityId: collectionId });

      return {
        status: 200 as const,
        body: { success: true, liked: false, count: result.count },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.unlikeCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },

  getCollection: async (args) => {
    try {
      const userId = getUserId(args.req);
      const input = args.params.slugOrId;

      const found = await loadReadableCollection(input, userId);
      if (!found.ok) return found.denied;
      const { access } = found;
      const collection = found.collection as NotebookCollectionFromQdrantRaw;

      const accessSource: 'owned' | 'shared' | 'authenticated' = access.isOwner
        ? 'owned'
        : collection.share_mode === 'groups'
          ? 'shared'
          : 'authenticated';

      const enriched = await enrichNotebookCollection(collection, accessSource);

      return {
        status: 200 as const,
        body: { success: true, collection: enriched },
      };
    } catch (error) {
      log.error('[notebookCollectionsContract.getCollection] Error:', error);
      return { status: 500 as const, body: { error: 'Internal server error' } };
    }
  },
});

/**
 * Mount the ts-rest notebook collections contract router onto an Express app.
 * Call this from routes.ts BEFORE mounting the legacy collectionsController router.
 *
 * `requireAuth` middleware MUST be applied at the path prefix in routes.ts
 * before calling this function — all 10 routes require authentication.
 */
export function mountNotebookCollectionsContractRouter(app: Application): void {
  createExpressEndpoints(notebookCollectionsContract, notebookCollectionsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'notebookCollectionsContract'),
  });
}
