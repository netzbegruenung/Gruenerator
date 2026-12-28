/**
 * Reading and changing a site draft from outside the editor (chat, MCP).
 *
 * The draft lives in the Y.Doc of the room `site-<id>`; the row is only what was last
 * published. So both read and write go to Hocuspocus: reading through `readSiteDraft`, writing
 * as an operation list through `POST /internal/site/:id/ops`, which applies it to the live doc
 * (an open editor shows it at once) or refuses the whole list. Never write `sections` into the
 * row here: the editor would not see it, and the next publish would overwrite it.
 */
import {
  claimRuns,
  heroLook,
  siteDraftFromSite,
  siteFormLabel,
  siteOpsSchema,
  type SiteImageFocus,
  type SiteBlock,
  type SiteDraft,
  type SiteListItem,
  type SiteOpIssue,
  type SitePublishIssue,
  type SiteRole,
  type Site,
} from '@gruenerator/contracts';
import {
  SITE_DRAFT_CHANGED_CODE,
  SITE_NOT_SEEDED_CODE,
  SITE_UNDO_GONE_CODE,
  siteDraftRevs,
  siteRichTextToMarkdown,
} from '@gruenerator/contracts/site-ydoc';

import { type UserSiteRow } from '../../database/schema/sites.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { hocuspocusInternal, HocuspocusInternalError } from '../collab/hocuspocusInternal.js';

import { requireSiteRole } from './siteAccess.js';
import { ensureSiteDraft, readSiteDraft } from './siteDraftDoc.js';
import { resolveSiteImage } from './siteImages.js';
import { toSite } from './siteMapper.js';
import { checkSitePublish, listSitesFor } from './siteService.js';

const db = getPostgresInstance();
const log = createLogger('siteDraftOps');

/** „Title (form, address)“: what tells two pages of the same name apart. */
export function siteName(site: SiteListItem): string {
  return `${site.site_title} (${siteFormLabel(site.preview?.format)}, ${site.subdomain})`;
}

/** A site the person can see, found by id, address or (unique) title. */
export function pickSite(
  sites: readonly SiteListItem[],
  ref: string
): { site: SiteListItem } | { error: string } {
  const needle = ref.trim().toLowerCase();
  const exact = sites.find((site) => site.id === needle || site.subdomain.toLowerCase() === needle);
  if (exact) return { site: exact };
  const byTitle = sites.filter((site) => site.site_title.toLowerCase().includes(needle));
  if (byTitle.length === 1) return { site: byTitle[0]! };
  if (byTitle.length > 1) {
    return {
      error: `Mehrere Seiten passen zu „${ref}“: ${byTitle.map(siteName).join(', ')}. Nenne die Adresse.`,
    };
  }
  return { error: `Keine Website „${ref}“ gefunden. sites_lesen ohne site listet deine Websites.` };
}

export async function findSite(
  userId: string,
  ref: string
): Promise<{ site: SiteListItem } | { error: string }> {
  return pickSite(await listSitesFor(userId), ref);
}

async function loadRow(siteId: string): Promise<UserSiteRow | null> {
  const rows = await db.query<UserSiteRow>(
    'SELECT * FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
    [siteId]
  );
  return rows[0] ?? null;
}

interface OutlineItem {
  id: string;
  title: string;
  text?: string;
  link?: string;
  image?: string;
  image_focus?: SiteImageFocus;
}

interface OutlineBlock {
  id: string;
  type: SiteBlock['type'];
  rev: string;
  hidden: boolean;
  background?: string;
  title?: string;
  subtitle?: string;
  text?: string;
  image?: string;
  layout?: string;
  imagePosition?: string;
  columns?: number;
  instagramUsername?: string;
  author?: string;
  role?: string;
  button?: string;
  link?: string;
  heading_bar?: true;
  image_focus?: SiteImageFocus;
  claim?: string;
  claim_highlight?: string;
  items?: OutlineItem[];
}

interface OutlinePage {
  id: string;
  slug: string;
  title: string;
  hidden: boolean;
  rev: string;
  /** Public path, the home page being '/<handle>'. */
  path: string;
  blocks: OutlineBlock[];
}

export interface SiteOutline {
  id: string;
  subdomain: string;
  role: SiteRole;
  is_published: boolean;
  page: Omit<SiteDraft, 'pages'> & { rev: string };
  pages: OutlinePage[];
  /** Where a link page's articles come from; absent when the person has no role there. */
  artikel_quelle?: { titel: string; adresse: string };
  publish: { ready: true } | { ready: false; issues: SitePublishIssue[] };
}

function outlineBlock(block: SiteBlock, rev: string): OutlineBlock {
  const base = {
    id: block.id,
    type: block.type,
    rev,
    hidden: block.hidden ?? false,
    ...(block.background ? { background: block.background } : {}),
    ...(block.headingBar ? { heading_bar: true as const } : {}),
  };
  const focus = (value: SiteImageFocus | undefined) => (value ? { image_focus: value } : {});
  switch (block.type) {
    case 'hero': {
      const runs = claimRuns(block.claim);
      const highlight = runs.find((run) => run.highlight)?.text;
      return {
        ...base,
        layout: heroLook(block),
        ...(runs.length ? { claim: runs.map((run) => run.text).join('') } : {}),
        ...(highlight ? { claim_highlight: highlight } : {}),
      };
    }
    case 'about':
      return { ...base, title: block.title, text: siteRichTextToMarkdown(block.content) };
    case 'text':
      return {
        ...base,
        title: block.title,
        subtitle: block.lead,
        text: siteRichTextToMarkdown(block.content),
        ...(block.imageUrl
          ? { image: block.imageUrl, imagePosition: block.imagePosition ?? 'rechts' }
          : {}),
      };
    case 'quote':
      return { ...base, text: block.text, title: block.author, subtitle: block.role };
    case 'callout':
      return {
        ...base,
        title: block.title,
        text: block.text,
        button: block.buttonLabel,
        link: block.buttonUrl,
      };
    case 'chat':
      return { ...base, title: block.title, text: block.text, button: block.buttonLabel };
    case 'posts':
      // Which articles it shows comes from the blog (`blog_lesen`), not from the block.
      return {
        ...base,
        title: block.title,
        ...(block.linkLabel ? { button: block.linkLabel } : {}),
        ...(block.columns ? { columns: block.columns } : {}),
      };
    case 'highlights':
    case 'milestones':
      return {
        ...base,
        title: block.title,
        ...(block.type === 'highlights' && block.columns ? { columns: block.columns } : {}),
        items: block.items.map((item) => ({ id: item.id, title: item.title, text: item.text })),
      };
    case 'faq':
      return {
        ...base,
        title: block.title,
        items: block.items.map((item) => ({
          id: item.id,
          title: item.title,
          text: siteRichTextToMarkdown(item.content),
        })),
      };
    case 'heroImage':
      return {
        ...base,
        title: block.title,
        subtitle: block.subtitle,
        image: block.imageUrl,
        ...focus(block.imageFocus),
      };
    case 'themes':
      return {
        ...base,
        ...(block.title ? { title: block.title } : {}),
        ...(block.columns ? { columns: block.columns } : {}),
        items: block.items.map((item) => ({
          id: item.id,
          title: item.title,
          text: siteRichTextToMarkdown(item.content),
          image: item.imageUrl,
          ...focus(item.imageFocus),
        })),
      };
    case 'actions':
      return {
        ...base,
        ...(block.title ? { title: block.title } : {}),
        ...(block.columns ? { columns: block.columns } : {}),
        items: block.items.map((item) => ({
          id: item.id,
          title: item.text,
          link: item.link,
          image: item.imageUrl,
          ...focus(item.imageFocus),
        })),
      };
    case 'socialFeed':
      return { ...base, title: block.title, instagramUsername: block.instagramUsername ?? '' };
    case 'contact':
      return {
        ...base,
        title: block.title,
        image: block.backgroundImageUrl,
        ...focus(block.backgroundFocus),
      };
  }
}

export type OutlineResult =
  | { ok: true; outline: SiteOutline }
  | { ok: false; code: 'not_found' | 'forbidden' | 'unavailable' };

/** The current draft as an outline with ids, markdown texts and revs, plus what blocks publishing. */
export async function readSiteOutline(userId: string, siteId: string): Promise<OutlineResult> {
  const access = await requireSiteRole(siteId, userId, 'viewer');
  if (typeof access === 'string') return { ok: false, code: access };
  const row = await loadRow(siteId);
  if (!row) return { ok: false, code: 'not_found' };
  const site = toSite(row);
  let draft: SiteDraft;
  try {
    await ensureSiteDraft(site);
    draft = (await readSiteDraft(site.id)) ?? siteDraftFromSite(site);
  } catch {
    return { ok: false, code: 'unavailable' };
  }
  const revs = siteDraftRevs(draft);
  const { pages, ...page } = draft;
  const checked = await checkSitePublish(site, draft, {
    groupId: access.groupId,
    creatorId: access.creatorId,
    userId,
  });
  const sourceId = draft.format?.kind === 'links' ? draft.format.postsFrom : undefined;
  const source = sourceId
    ? (await listSitesFor(userId)).find((candidate) => candidate.id === sourceId)
    : undefined;
  return {
    ok: true,
    outline: {
      id: site.id,
      subdomain: site.subdomain,
      role: access.role,
      is_published: site.is_published === true,
      page: { ...page, rev: revs['page'] ?? '' },
      pages: pages.map((p) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        hidden: p.hidden ?? false,
        rev: revs[p.id] ?? '',
        path: p.slug ? `/${site.subdomain}/${p.slug}` : `/${site.subdomain}`,
        blocks: p.blocks.map((block) => outlineBlock(block, revs[block.id] ?? '')),
      })),
      ...(source
        ? { artikel_quelle: { titel: source.site_title, adresse: source.subdomain } }
        : {}),
      publish: checked.ok ? { ready: true } : { ready: false, issues: checked.issues },
    },
  };
}

export type ApplyOpsResult =
  | {
      ok: true;
      added: { op: number; id: string }[];
      outline: SiteOutline | null;
      /** Whether the step can be taken back under the `undoKey` it was sent with. */
      undoable: boolean;
    }
  | { ok: false; code: 'not_found' | 'forbidden' | 'unavailable' }
  | { ok: false; code: 'invalid'; issues: SiteOpIssue[] }
  | { ok: false; code: 'changed'; stale: string[] };

const IMAGE_FIELDS = ['image', 'profile_image'] as const;

/** Image references (`mediathek:`, `stock:`) → URLs, in place on a copy of the raw ops. */
async function resolveImages(
  userId: string,
  ops: readonly unknown[]
): Promise<{ ops: unknown[] } | { issues: SiteOpIssue[] }> {
  const issues: SiteOpIssue[] = [];
  const out: unknown[] = [];
  for (const [index, raw] of ops.entries()) {
    if (!raw || typeof raw !== 'object') {
      out.push(raw);
      continue;
    }
    const op = { ...(raw as Record<string, unknown>) };
    const targets: { holder: Record<string, unknown>; path: string }[] = [
      { holder: op, path: `ops.${index}` },
    ];
    if (Array.isArray(op['items'])) {
      op['items'] = op['items'].map((item: unknown, itemIndex) => {
        if (!item || typeof item !== 'object') return item;
        const copy = { ...(item as Record<string, unknown>) };
        targets.push({ holder: copy, path: `ops.${index}.items.${itemIndex}` });
        return copy;
      });
    }
    for (const { holder, path } of targets) {
      for (const field of IMAGE_FIELDS) {
        const value = holder[field];
        if (typeof value !== 'string') continue;
        const resolved = await resolveSiteImage(userId, value);
        if (resolved.ok) holder[field] = resolved.url;
        else issues.push({ path: `${path}.${field}`, message: resolved.message });
      }
    }
    out.push(op);
  }
  return issues.length ? { issues } : { ops: out };
}

/** The article source of `set_format`: a site by id, address or title → its id. */
async function resolveSources(
  userId: string,
  siteId: string,
  ops: readonly unknown[]
): Promise<{ ops: unknown[] } | { issues: SiteOpIssue[] }> {
  const issues: SiteOpIssue[] = [];
  const out: unknown[] = [];
  for (const [index, raw] of ops.entries()) {
    const op = raw as { op?: unknown; posts_from?: unknown } | null;
    const ref = op?.op === 'set_format' ? op.posts_from : undefined;
    if (typeof ref !== 'string' || ref.trim() === '') {
      out.push(raw);
      continue;
    }
    const found = await findSite(userId, ref);
    const problem =
      'error' in found
        ? found.error
        : found.site.id === siteId
          ? 'Die Seite kann nicht ihre eigene Quelle sein. Lass posts_from leer für eigene Artikel.'
          : found.site.role === 'viewer'
            ? `Für Artikel aus „${found.site.site_title}“ brauchst du dort Schreibrechte.`
            : null;
    if (problem !== null) issues.push({ path: `ops.${index}.posts_from`, message: problem });
    else if ('site' in found) out.push({ ...op, posts_from: found.site.id });
  }
  return issues.length ? { issues } : { ops: out };
}

/**
 * Applies an operation list to the draft, all or nothing. Editor role. A changed block since the
 * read (`rev`) refuses the list with the stale ids; the caller reads again and retries.
 */
export async function applySiteDraftOps(
  userId: string,
  siteId: string,
  rawOps: readonly unknown[],
  options: { undoKey?: string } = {}
): Promise<ApplyOpsResult> {
  const access = await requireSiteRole(siteId, userId, 'editor');
  if (typeof access === 'string') return { ok: false, code: access };

  const resolved = await resolveImages(userId, rawOps);
  if ('issues' in resolved) return { ok: false, code: 'invalid', issues: resolved.issues };
  const sourced = await resolveSources(userId, siteId, resolved.ops);
  if ('issues' in sourced) return { ok: false, code: 'invalid', issues: sourced.issues };
  const parsed = siteOpsSchema.safeParse(sourced.ops);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'invalid',
      issues: parsed.error.issues.map((issue) => ({
        path: ['ops', ...issue.path].join('.'),
        message: issue.message,
      })),
    };
  }

  const row = await loadRow(siteId);
  if (!row) return { ok: false, code: 'not_found' };
  let answer: { added?: { op: number; id: string }[]; undoable?: boolean };
  try {
    await ensureSiteDraft(toSite(row));
    answer = (await hocuspocusInternal('POST', `/internal/site/${siteId}/ops`, {
      ops: parsed.data,
      ...(options.undoKey ? { undoKey: options.undoKey } : {}),
    })) as typeof answer;
  } catch (error) {
    if (error instanceof HocuspocusInternalError) {
      const body = (error.body ?? {}) as { code?: unknown; stale?: unknown; issues?: unknown };
      if (error.status === 409 && body.code === SITE_DRAFT_CHANGED_CODE) {
        return {
          ok: false,
          code: 'changed',
          stale: Array.isArray(body.stale) ? body.stale.map(String) : [],
        };
      }
      if (error.status === 400 && Array.isArray(body.issues)) {
        return { ok: false, code: 'invalid', issues: body.issues as SiteOpIssue[] };
      }
      if (error.status === 404) return { ok: false, code: 'not_found' };
      if (error.status === 409 && body.code === SITE_NOT_SEEDED_CODE) {
        return { ok: false, code: 'unavailable' };
      }
    }
    return { ok: false, code: 'unavailable' };
  }
  // The write is done: a failed read afterwards must not report it as failed, or the caller
  // retries and adds the same blocks twice.
  const after = await readSiteOutline(userId, siteId).catch((error: unknown) => {
    log.warn(`outline after ops on ${siteId} failed: ${String(error)}`);
    return null;
  });
  return {
    ok: true,
    added: answer.added ?? [],
    outline: after?.ok ? after.outline : null,
    undoable: answer.undoable === true,
  };
}

export type UndoStepResult =
  { ok: true } | { ok: false; code: 'gone' | 'not_found' | 'forbidden' | 'unavailable' };

/**
 * Takes back every change an AI step made under `undoKey` („Zurücknehmen“ under a chat answer).
 * Editor role, like making the change. Edits others made since stay; a key that was taken back
 * already, or is older than a day, answers `gone`.
 */
export async function undoSiteAiStep(
  userId: string,
  siteId: string,
  undoKey: string
): Promise<UndoStepResult> {
  const access = await requireSiteRole(siteId, userId, 'editor');
  if (typeof access === 'string') return { ok: false, code: access };
  try {
    await hocuspocusInternal('POST', `/internal/site/${siteId}/undo`, { undoKey });
    return { ok: true };
  } catch (error) {
    if (error instanceof HocuspocusInternalError) {
      const body = (error.body ?? {}) as { code?: unknown };
      if (error.status === 410 && body.code === SITE_UNDO_GONE_CODE)
        return { ok: false, code: 'gone' };
      if (error.status === 404) return { ok: false, code: 'not_found' };
    }
    return { ok: false, code: 'unavailable' };
  }
}

export type RenameSiteResult = { ok: true; site: Site } | Exclude<ApplyOpsResult, { ok: true }>;

/**
 * Renames a site from outside the editor (the overview tile). The title goes into the draft like
 * any edit, with the page rev read just before; the row's `site_title` follows at once, because
 * the overview lists the row and would otherwise show the old name until the next publish. The
 * public site keeps its published snapshot. Editor role.
 */
export async function renameSiteFor(
  userId: string,
  siteId: string,
  title: string
): Promise<RenameSiteResult> {
  const read = await readSiteOutline(userId, siteId);
  if (!read.ok) return read;
  const applied = await applySiteDraftOps(userId, siteId, [
    { op: 'set_page', rev: read.outline.page.rev, site_title: title },
  ]);
  if (!applied.ok) return applied;
  const rows = await db.query<UserSiteRow>(
    'UPDATE user_sites SET site_title = $1 WHERE id = $2 AND deleted_at IS NULL RETURNING *',
    [title.trim(), siteId]
  );
  const row = rows?.[0];
  if (!row) return { ok: false, code: 'not_found' };
  return { ok: true, site: toSite(row) };
}
