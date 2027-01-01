/**
 * Everything a person currently shares by link or publicly, across content
 * kinds — the read side of "Geteilte Inhalte" in the Datenschutz settings.
 *
 * Each kind keeps its own share columns (there is no shared share table), so
 * there is one reader per kind. Ending a share stays with each kind's own
 * route (ownership check, project-share cleanup); this module only reads.
 *
 * Project shares (`share_mode = 'groups'`, `group_content_shares`) are a
 * different audience and deliberately not listed.
 */
import { buildChatThreadSlug, buildNotebookSlug } from '@gruenerator/shared/utils';
import { and, desc, eq, gt, isNull, ne, or } from 'drizzle-orm';

import {
  chatThreads,
  collaborative_documents,
  explainables,
  sharedMedia,
  userAgents,
  userSites,
  userTemplates,
  userTextForms,
} from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { notTrashed } from '../../database/trash.js';
import { createLogger } from '../../utils/logger.js';
import { toIsoOrNull } from '../../utils/toIsoString.js';

import type {
  SharedContentAudience,
  SharedContentItem,
  SharedContentKind,
  SharedContentListResponse,
} from '@gruenerator/contracts';

const log = createLogger('shareInventory');

type Reader = (userId: string) => Promise<SharedContentItem[]>;

/** share_mode 'authenticated' + is_public → listed in the Marktplatz. */
function marketplaceAudience(isPublic: boolean | null): SharedContentAudience {
  return isPublic ? 'oeffentlich' : 'angemeldete';
}

const readChatThreads: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: chatThreads.id,
      title: chatThreads.title,
      slug_suffix: chatThreads.slug_suffix,
      updated_at: chatThreads.updated_at,
    })
    .from(chatThreads)
    .where(
      and(
        eq(chatThreads.user_id, userId),
        eq(chatThreads.share_mode, 'authenticated'),
        notTrashed(chatThreads)
      )
    )
    .orderBy(desc(chatThreads.updated_at));
  return rows.map((row) => ({
    kind: 'chat_thread',
    id: row.id,
    ref: row.id,
    title: row.title || 'Unbenannter Chat',
    changedAt: toIsoOrNull(row.updated_at),
    audience: 'angemeldete',
    url: `/chat/geteilt/${row.slug_suffix ? buildChatThreadSlug(row.title, row.slug_suffix) : row.id}`,
  }));
};

const readDocuments: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: collaborative_documents.id,
      title: collaborative_documents.title,
      share_mode: collaborative_documents.share_mode,
      is_public: collaborative_documents.is_public,
      updated_at: collaborative_documents.updated_at,
      document_subtype: collaborative_documents.document_subtype,
    })
    .from(collaborative_documents)
    .where(
      and(
        eq(collaborative_documents.created_by, userId),
        or(
          eq(collaborative_documents.is_public, true),
          ne(collaborative_documents.share_mode, 'private')
        ),
        notTrashed(collaborative_documents),
        eq(collaborative_documents.is_deleted, false)
      )
    )
    .orderBy(desc(collaborative_documents.updated_at));
  return rows.map((row) => ({
    kind: 'document',
    id: row.id,
    ref: row.id,
    title: row.title,
    changedAt: toIsoOrNull(row.updated_at),
    audience: row.share_mode === 'authenticated' ? 'angemeldete' : 'link',
    // Boards share the table but open in the board view; /office picks the editor
    // for every other subtype (text, sheets, slides, PDF, canvas).
    url: row.document_subtype === 'boards' ? `/boards/${row.id}` : `/office/${row.id}`,
  }));
};

const readExplainables: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: explainables.id,
      title: explainables.title,
      share_mode: explainables.share_mode,
      share_token: explainables.share_token,
      updated_at: explainables.updated_at,
    })
    .from(explainables)
    .where(
      and(
        eq(explainables.user_id, userId),
        ne(explainables.share_mode, 'private'),
        notTrashed(explainables)
      )
    )
    .orderBy(desc(explainables.updated_at));
  return rows.flatMap((row): SharedContentItem[] =>
    row.share_token
      ? [
          {
            kind: 'explainable',
            id: row.id,
            ref: row.id,
            title: row.title,
            changedAt: toIsoOrNull(row.updated_at),
            audience: row.share_mode === 'public' ? 'link' : 'angemeldete',
            url: `/e/${row.share_token}`,
          },
        ]
      : []
  );
};

/**
 * Only Datei-Transfers. Every Mediathek item carries an unguessable token
 * that opens it for as long as it exists — there is no "shared" state to
 * list or end, so ordinary items stay in the Mediathek.
 */
const readTransfers: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: sharedMedia.id,
      title: sharedMedia.title,
      file_name: sharedMedia.file_name,
      share_token: sharedMedia.share_token,
      created_at: sharedMedia.created_at,
    })
    .from(sharedMedia)
    .where(
      and(
        eq(sharedMedia.user_id, userId),
        eq(sharedMedia.media_type, 'transfer'),
        or(isNull(sharedMedia.expires_at), gt(sharedMedia.expires_at, new Date())),
        notTrashed(sharedMedia)
      )
    )
    .orderBy(desc(sharedMedia.created_at));
  return rows.map((row) => ({
    kind: 'transfer',
    id: row.id,
    ref: row.share_token,
    title: row.title || row.file_name || 'Datei-Transfer',
    changedAt: toIsoOrNull(row.created_at),
    audience: 'link',
    url: `/share/${row.share_token}`,
  }));
};

const readSites: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: userSites.id,
      site_title: userSites.site_title,
      updated_at: userSites.updated_at,
    })
    .from(userSites)
    .where(
      and(eq(userSites.user_id, userId), eq(userSites.is_published, true), notTrashed(userSites))
    )
    .orderBy(desc(userSites.updated_at));
  return rows.map((row) => ({
    kind: 'site',
    id: row.id,
    ref: row.id,
    title: row.site_title,
    changedAt: toIsoOrNull(row.updated_at),
    audience: 'oeffentlich',
    url: '/sites',
  }));
};

const readAgents: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: userAgents.id,
      identifier: userAgents.identifier,
      title: userAgents.title,
      is_public: userAgents.is_public,
      updated_at: userAgents.updated_at,
    })
    .from(userAgents)
    .where(
      and(
        eq(userAgents.user_id, userId),
        eq(userAgents.share_mode, 'authenticated'),
        notTrashed(userAgents)
      )
    )
    .orderBy(desc(userAgents.updated_at));
  return rows.map((row) => ({
    kind: 'agent',
    id: row.id,
    ref: row.identifier,
    title: row.title,
    changedAt: toIsoOrNull(row.updated_at),
    audience: marketplaceAudience(row.is_public),
    url: `/agentura/agent/${encodeURIComponent(row.identifier)}`,
  }));
};

const readRecipes: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: userTextForms.id,
      mention: userTextForms.mention,
      title: userTextForms.title,
      is_public: userTextForms.is_public,
      updated_at: userTextForms.updated_at,
    })
    .from(userTextForms)
    .where(
      and(
        eq(userTextForms.user_id, userId),
        eq(userTextForms.share_mode, 'authenticated'),
        notTrashed(userTextForms)
      )
    )
    .orderBy(desc(userTextForms.updated_at));
  return rows.map((row) => ({
    kind: 'recipe',
    id: row.id,
    ref: row.mention,
    title: row.title,
    changedAt: toIsoOrNull(row.updated_at),
    audience: marketplaceAudience(row.is_public),
    url: `/agentura/rezept/${encodeURIComponent(row.mention)}`,
  }));
};

/** `is_private = false` covers both the published and the in-review state. */
const readTemplates: Reader = async (userId) => {
  const rows = await getDrizzleInstance()
    .select({
      id: userTemplates.id,
      title: userTemplates.title,
      updated_at: userTemplates.updated_at,
    })
    .from(userTemplates)
    .where(
      and(
        eq(userTemplates.user_id, userId),
        eq(userTemplates.is_private, false),
        eq(userTemplates.is_example, false),
        notTrashed(userTemplates)
      )
    )
    .orderBy(desc(userTemplates.updated_at));
  return rows.map((row) => ({
    kind: 'template',
    id: row.id,
    ref: row.id,
    title: row.title,
    changedAt: toIsoOrNull(row.updated_at),
    audience: 'oeffentlich',
    url: `/vorlagen/v/${row.id}`,
  }));
};

let notebookHelper: NotebookQdrantHelper | null = null;

/** Notebooks live in Qdrant; the light listing skips the per-collection document lookups. */
const readNotebooks: Reader = async (userId) => {
  notebookHelper ??= new NotebookQdrantHelper();
  const collections = await notebookHelper.getUserNotebookCollectionsLight(userId);
  return collections
    .filter((c) => c.share_mode === 'authenticated')
    .map((c) => ({
      kind: 'notebook',
      id: c.id,
      ref: c.id,
      title: c.name,
      changedAt: c.updated_at || null,
      audience: marketplaceAudience(c.is_public),
      url: `/notebooks/${c.slug_suffix ? buildNotebookSlug(c.name, c.slug_suffix) : c.id}`,
    }));
};

const READERS = {
  chat_thread: readChatThreads,
  document: readDocuments,
  explainable: readExplainables,
  notebook: readNotebooks,
  transfer: readTransfers,
  site: readSites,
  agent: readAgents,
  recipe: readRecipes,
  template: readTemplates,
} satisfies Record<SharedContentKind, Reader>;

/**
 * Reads every kind in parallel. A failing source is reported in
 * `unavailable` instead of looking like "nothing shared".
 */
export async function listSharedContent(userId: string): Promise<SharedContentListResponse> {
  const kinds = Object.keys(READERS) as SharedContentKind[];
  const results = await Promise.allSettled(kinds.map((kind) => READERS[kind](userId)));
  const items: SharedContentItem[] = [];
  const unavailable: SharedContentKind[] = [];
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      items.push(...result.value);
    } else {
      unavailable.push(kinds[i]);
      log.error(`[shareInventory] ${kinds[i]} failed:`, result.reason);
    }
  });
  items.sort((a, b) => (b.changedAt ?? '').localeCompare(a.changedAt ?? ''));
  return { items, unavailable };
}
