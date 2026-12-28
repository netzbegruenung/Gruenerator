import {
  isSiteImage,
  previewSiteSnapshotSchema,
  siteDraftFromSite,
  siteFormFieldSchema,
  type SiteDraft,
  type SiteFormField,
  type SiteFormProposalPage,
  type SiteFormSuggestion,
  type SiteListItem,
} from '@gruenerator/contracts';

import { type UserSiteRow } from '../../database/schema/sites.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { hideTraceContent } from '../telemetry/langfuseTelemetry.js';

import { readSiteDraft } from './siteDraftDoc.js';
import { toSite } from './siteMapper.js';
import { listSitesFor } from './siteService.js';

const log = createLogger('siteFormSuggestions');

const FIELDS = siteFormFieldSchema.options;
const SITES_READ = 3;
const VALUES_PER_FIELD = 2;
/** The proposal's bounds (`siteFormProposalSchema`). */
const SUGGESTIONS_MAX = 12;
const ROLE_MAX = 80;
const VALUE_MAX = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A value the model read in an earlier chat; it only counts once found there word for word. */
export interface ChatFinding {
  field: SiteFormField;
  value: string;
  threadId: string;
}

type Candidate = Omit<SiteFormSuggestion, 'id' | 'preselected'> & {
  /** Online on a page that carries the name of the new one. */
  samePublished: boolean;
};

/**
 * What the person could take over: details from their own sites and checked findings from earlier
 * chats. Never for a chat others can read, and never for a field the person filled in themselves.
 */
export async function suggestFormFields(input: {
  userId: string;
  threadId: string | null;
  inProject: boolean;
  known: SiteFormProposalPage;
  findings: readonly ChatFinding[];
}): Promise<SiteFormSuggestion[]> {
  if (input.inProject) return [];
  try {
    if (input.threadId && (await othersCanRead(input.threadId, input.userId))) return [];
    const own = await fromOwnSites(input.userId, input.known.name);
    // Without a chat of its own there is no telling who reads along.
    const found = input.threadId
      ? await fromChats(
          input.userId,
          input.threadId,
          input.findings.filter((finding) => !filledIn(finding.field, input.known))
        )
      : [];
    return toSuggestions([...own, ...found], input.known);
  } catch (error) {
    // Only the name: a message could repeat a value.
    log.warn(`no suggestions: ${error instanceof Error ? error.name : 'unknown error'}`);
    return [];
  }
}

/** As `isSharedThread` of the memory review; a chat that is not the person's own counts too. */
async function othersCanRead(threadId: string, userId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ shared: boolean }>(
    `SELECT (
       EXISTS (
         SELECT 1 FROM group_content_shares
         WHERE content_type = 'chat_threads' AND content_id = $1::text
       )
       OR NOT EXISTS (
         SELECT 1 FROM chat_threads
         WHERE id = $2::uuid AND user_id::text = $3::text AND deleted_at IS NULL
           AND doc_id IS NULL
           AND COALESCE(share_mode, 'private') = 'private'
           AND is_public IS NOT TRUE
           AND COALESCE(permissions, '{}'::jsonb) = '{}'::jsonb
       )
     ) AS shared`,
    [threadId, threadId, userId]
  );
  return rows[0]?.shared !== false;
}

const carriesName = (title: string, name: string) =>
  title.toLowerCase().includes(name.trim().toLowerCase());

/** Sites the person created for themselves, those of the same name first, then the latest. */
async function fromOwnSites(userId: string, name: string): Promise<Candidate[]> {
  const mine = (await listSitesFor(userId)).filter(
    (site) => site.is_creator && site.group === null
  );
  const own = [
    ...mine.filter((site) => carriesName(site.site_title, name)),
    ...mine.filter((site) => !carriesName(site.site_title, name)),
  ].slice(0, SITES_READ);
  if (own.length === 0) return [];
  const rows = await getPostgresInstance().query<UserSiteRow>(
    `SELECT * FROM user_sites
      WHERE id = ANY($1::uuid[]) AND user_id = $2 AND group_id IS NULL AND deleted_at IS NULL`,
    [own.map((site) => site.id), userId]
  );
  const perSite = await Promise.all(own.map((site) => fromSite(site, rows, name)));
  const all = perSite.flat();
  return [...all.filter((c) => c.samePublished), ...all.filter((c) => !c.samePublished)];
}

async function fromSite(
  item: SiteListItem,
  rows: readonly UserSiteRow[],
  name: string
): Promise<Candidate[]> {
  const row = rows.find((candidate) => candidate.id === item.id);
  if (!row) return [];
  // The editor's unpublished changes live in its draft; without it the row still counts.
  const draft = await readSiteDraft(row.id).catch(() => null);
  const live =
    row.is_published && row.moderation === 'ok'
      ? previewSiteSnapshotSchema.safeParse(row.published_snapshot)
      : null;
  // People also build pages for others; those details are offered, never ticked.
  const sameName = !!live?.success && carriesName(live.data.site_title, name);
  const candidates = (values: SiteValues, samePublished: boolean, date: string | null) =>
    valuesOf(values).map(([field, value]) => ({
      field,
      value,
      samePublished,
      origin: {
        kind: 'site' as const,
        label: item.site_title || item.subdomain,
        ...(date ? { date: new Date(date).toISOString() } : {}),
      },
    }));
  const site = toSite(row);
  return [
    ...(live?.success
      ? candidates(
          { ...live.data, format: live.data.sections.format },
          sameName,
          site.last_published
        )
      : []),
    ...candidates(draft ?? siteDraftFromSite(site), false, site.updated_at),
  ];
}

/**
 * The findings whose value a message of the named chat holds. Only chats that are the person's
 * own and nobody else's business: not trashed, not temporary, not shared into a project.
 */
async function fromChats(
  userId: string,
  currentThreadId: string,
  findings: readonly ChatFinding[]
): Promise<Candidate[]> {
  // A photo is left out: a path read in a chat says nothing about whose picture it is.
  const usable = findings
    .map((finding) => ({ ...finding, value: finding.value.trim() }))
    .filter(
      ({ field, value, threadId }) =>
        field !== 'foto' && value && value.length <= VALUE_MAX && UUID_RE.test(threadId)
    );
  if (usable.length === 0) return [];
  const threadIds = [...new Set(usable.map((finding) => finding.threadId.toLowerCase()))];
  await keepPrivate(currentThreadId, threadIds);
  const messages = await getPostgresInstance().query<{
    id: string;
    title: string | null;
    updated_at: Date | string;
    content: string;
  }>(
    `SELECT t.id, t.title, t.updated_at, m.content
       FROM chat_threads t
       JOIN chat_messages m ON m.thread_id = t.id
      WHERE t.id = ANY($1::uuid[]) AND t.user_id::text = $2 AND t.deleted_at IS NULL
        AND COALESCE(t.status, 'regular') = 'regular'
        AND t.is_temporary = false
        AND NOT EXISTS (
          SELECT 1 FROM group_content_shares s
           WHERE s.content_type = 'chat_threads' AND s.content_id = t.id::text
        )
        AND m.role IN ('user', 'assistant')
        AND (m.role = 'assistant' OR m.user_id::text = $2)
        AND m.content IS NOT NULL
      ORDER BY m.created_at DESC`,
    [threadIds, userId]
  );
  return usable.flatMap(({ field, value, threadId }) => {
    for (const message of messages) {
      if (message.id !== threadId.toLowerCase()) continue;
      const written =
        field === 'telefon'
          ? numberIn(message.content, value)
          : holds(message.content, value)
            ? value
            : null;
      if (!written) continue;
      const origin = {
        kind: 'chat' as const,
        label: message.title || 'Früherer Chat',
        date: new Date(message.updated_at).toISOString(),
      };
      return [{ field, value: written, samePublished: false, origin }];
    }
    return [];
  });
}

/**
 * As `markIfFromPrivateThreads` of the chat: before text of a chat that read calendar or meetings
 * is read, this one keeps its content out of the traces too.
 */
async function keepPrivate(currentThreadId: string, sourceIds: string[]): Promise<void> {
  const db = getPostgresInstance();
  const rows = await db.query<{ held: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM chat_threads
        WHERE id = ANY($1::uuid[]) AND holds_private_content AND deleted_at IS NULL
     ) AS held`,
    [sourceIds]
  );
  if (!rows[0]?.held) return;
  hideTraceContent();
  await db.query(`UPDATE chat_threads SET holds_private_content = TRUE WHERE id = $1`, [
    currentThreadId,
  ]);
}

/** Word for word: not a piece of a longer word, address or handle. */
function holds(text: string, value: string): boolean {
  for (let at = text.indexOf(value); at !== -1; at = text.indexOf(value, at + 1)) {
    const before = text.slice(Math.max(0, at - 2), at);
    const after = text.slice(at + value.length, at + value.length + 2);
    if (
      !/(?:[\p{L}\p{N}_+-]|[\p{L}\p{N}]\.)$/u.test(before) &&
      !/^(?:[\p{L}\p{N}_+-]|\.[\p{L}\p{N}])/u.test(after)
    ) {
      return true;
    }
  }
  return false;
}

/** Spaces, `/` and `-` do not count, and `+49`/`+43` is the leading `0`. */
const plainNumber = (number: string) => number.replace(/[\s/-]/g, '').replace(/^\+4[39]/, '0');

/** The number as the text writes it, if it holds the whole of it. */
function numberIn(text: string, value: string): string | null {
  const wanted = plainNumber(value);
  if (!/^\+?\d{6,}$/.test(wanted)) return null;
  const runs = text.match(/\+?\d(?:[\p{Zs}\t/-]*\d)*/gu) ?? [];
  return runs.find((run) => plainNumber(run) === wanted) ?? null;
}

/** What a draft holds flat; the row and its snapshot keep the form in `sections`. */
type SiteValues = Partial<
  Pick<
    SiteDraft,
    'tagline' | 'contact_email' | 'contact_phone' | 'social_links' | 'profile_image' | 'format'
  >
>;

function valuesOf(site: SiteValues): [SiteFormField, string][] {
  const { format } = site;
  // As the published page serves it, so a draft and its snapshot name one photo.
  const image = (site.profile_image ?? '').replace(/\/download$/, '/preview');
  const values: Partial<Record<SiteFormField, string | null | undefined>> = {
    // A website often greets here; only a short line reads as a role.
    funktion: (site.tagline?.length ?? 0) <= ROLE_MAX ? site.tagline : undefined,
    telefon: site.contact_phone,
    email: site.contact_email,
    anschrift: format?.kind === 'card' ? format.address : undefined,
    foto: image.startsWith('/') && isSiteImage(image) ? image : undefined,
  };
  return FIELDS.flatMap((field) => {
    const value = (values[field] ?? site.social_links?.[field] ?? '').trim();
    return value && value.length <= VALUE_MAX ? [[field, value] as [SiteFormField, string]] : [];
  });
}

function filledIn(field: SiteFormField, page: SiteFormProposalPage): boolean {
  switch (field) {
    case 'funktion':
      return !!page.tagline;
    case 'telefon':
      return !!page.phone;
    case 'email':
      return !!page.email;
    case 'anschrift':
      return !!page.address;
    case 'foto':
      return !!page.image;
    default:
      return !!page.socialLinks?.[field];
  }
}

/**
 * Each value once, at most two a field, and only a field's first one ticked (the second could not
 * apply). If the proposal is full, every field keeps its first value before any gets a second.
 */
function toSuggestions(
  candidates: readonly Candidate[],
  known: SiteFormProposalPage
): SiteFormSuggestion[] {
  const byField = FIELDS.filter((field) => !filledIn(field, known)).map((field) => {
    const seen = new Set<string>();
    return candidates
      .filter((c) => c.field === field && !seen.has(c.value) && !!seen.add(c.value))
      .slice(0, VALUES_PER_FIELD);
  });
  const kept = new Set(
    Array.from({ length: VALUES_PER_FIELD }, (_, rank) =>
      byField.flatMap((values) => values[rank] ?? [])
    )
      .flat()
      .slice(0, SUGGESTIONS_MAX)
  );
  return byField
    .flatMap((values) => values.map((candidate, rank) => ({ candidate, first: rank === 0 })))
    .filter(({ candidate }) => kept.has(candidate))
    .map(({ candidate: { samePublished, ...rest }, first }, index) => ({
      id: `vorschlag-${index + 1}`,
      ...rest,
      preselected: samePublished && first,
    }));
}
