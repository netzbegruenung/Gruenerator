/**
 * Projekt-Feed, Beiträge, Kommentare und Aufgaben-Board über das MCP-Werkzeug
 * `groups` (Overrides in `serverFactory.ts`).
 *
 * Alle Rechte liegen in den Diensten, die auch die Web-Routen nutzen
 * (`createGroupPost`, `createShareComment`, `loadProjectTaskBoard` …): hier wird
 * nichts umgangen. Eine Karte der Person ist im MCP das zweistufige `confirm`;
 * schreibende Aktionen melden ohne `confirm=true` nur, was passieren würde.
 * Namen erscheinen so, wie sie auch das Web zeigt (Absender*in der Freigabe,
 * Autor*in des Kommentars) — Mitgliederlisten gibt es nicht.
 */
import { z } from 'zod';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { embedUntrusted } from '../../services/ai/untrustedContent.js';
import { hydrateGroupContent } from '../../services/groups/groupContent.js';
import {
  createShareComment,
  findViewer,
  listShareComments,
} from '../../services/groups/groupFeed.js';
import { ARCHIVED_PROJECT_READ_ONLY } from '../../services/groups/groupMembership.js';
import { createGroupPost } from '../../services/groups/groupPosts.js';
import {
  formatProjectTaskBoard,
  loadProjectTaskBoard,
} from '../../services/groups/projectTaskBoard.js';
import { createLogger } from '../../utils/logger.js';

import { addCardDirect, resolveMemberGroup } from './mcpMutations.js';

const log = createLogger('McpProjectFeed');

type McpResult =
  { ok: true; note: string } | { needsConfirmation: true; note: string } | { error: string };

type Args = Record<string, unknown>;

const NOT_MEMBER = 'Projekt nicht gefunden, oder du bist kein Mitglied.';
const FAILED = 'Aktion fehlgeschlagen — das Projekt hat sie nicht angenommen.';
const EXCERPT_CHARS = 300;
const FEED_MAX = 30;
const FEED_DEFAULT = 15;

/** Zusatzfelder der Aktionen feed/post/comment/aufgabe_setzen am `groups`-Werkzeug. */
export const projectFeedShape = {
  shareId: z
    .string()
    .optional()
    .describe(
      'feed: Kommentare dieses Eintrags lesen; comment: Eintrag, den es betrifft (aus feed)'
    ),
  body: z.string().optional().describe('Text des Beitrags (post) bzw. des Kommentars (comment)'),
  parentId: z.string().optional().describe('comment: Antwort auf diesen Kommentar (commentId)'),
  dueDate: z.string().optional().describe('aufgabe_setzen: Frist als YYYY-MM-DD'),
};

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

async function authorNameOf(userId: string): Promise<string> {
  const row = (await getPostgresInstance().queryOne(
    'SELECT display_name, first_name FROM profiles WHERE id = $1',
    [userId]
  )) as { display_name: string | null; first_name: string | null } | null;
  return row?.display_name || row?.first_name || 'Jemand';
}

/** Ein Dienstfehler wird zur deutschen Meldung, nie zum Wurf an den Client. */
async function guarded(label: string, run: () => Promise<McpResult>): Promise<McpResult> {
  try {
    return await run();
  } catch (error) {
    log.error(`${label} failed:`, error);
    return { error: FAILED };
  }
}

interface FeedEntry {
  shareId: string | null;
  kind: string;
  title: string;
  by: string | null;
  at: string | null;
  comments: number;
  pinned: boolean;
  note: string | null;
}

const KIND_LABELS: Record<string, string> = {
  group_posts: 'Beitrag',
  collaborative_documents: 'Dokument',
  documents: 'Datei',
  notebooks: 'Notebook',
  system_notebooks: 'Notebook',
  generators: 'Grünerator',
  user_agents: 'Agent',
  system_agents: 'Agent',
  recipes: 'Rezept',
  system_recipes: 'Rezept',
  texts: 'Text',
  templates: 'Vorlage',
  canvas_templates: 'Sharepic-Vorlage',
};

function titleOf(bucket: string, row: Record<string, unknown>): string {
  if (bucket === 'group_posts') {
    const body = str(row.body).replace(/\s+/g, ' ');
    if (body) return body.length > EXCERPT_CHARS ? `${body.slice(0, EXCERPT_CHARS)}…` : body;
    return '(Beitrag mit Dateien)';
  }
  return str(row.title) || str(row.name) || str(row.filename) || str(row.id) || '(ohne Titel)';
}

function toEntries(buckets: Record<string, Record<string, unknown>[]>): FeedEntry[] {
  const entries: FeedEntry[] = [];
  for (const [bucket, rows] of Object.entries(buckets)) {
    const kind = KIND_LABELS[bucket];
    if (!kind) continue;
    for (const row of rows) {
      const share = (row.share ?? null) as Record<string, unknown> | null;
      const by = str(row.shared_by_name);
      entries.push({
        shareId: share && typeof share.shareId === 'string' ? share.shareId : null,
        kind,
        title: titleOf(bucket, row),
        by: by && by !== 'Unknown User' ? by : null,
        at: str(row.shared_at) || null,
        comments: share && typeof share.commentCount === 'number' ? share.commentCount : 0,
        pinned: !!share?.pinnedAt,
        note: share ? str(share.note) || null : null,
      });
    }
  }
  const time = (s: string | null) => (s ? Date.parse(s) || 0 : 0);
  // Wie das Web: Angeheftetes zuerst, dann neueste Freigabe zuerst.
  return entries.sort((a, b) =>
    a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : time(b.at) - time(a.at)
  );
}

function entryLine(e: FeedEntry): string {
  const parts = [`[${e.kind}] ${e.title}`];
  if (e.by) parts.push(`von ${e.by}`);
  if (e.at) parts.push(e.at.slice(0, 10));
  if (e.pinned) parts.push('angeheftet');
  if (e.comments > 0) parts.push(`${e.comments} Kommentar${e.comments === 1 ? '' : 'e'}`);
  if (e.note) parts.push(`Notiz: ${e.note}`);
  if (e.shareId) parts.push(`shareId=${e.shareId}`);
  return `- ${parts.join(' · ')}`;
}

function feedLimit(args: Args): number {
  const n = typeof args.limit === 'number' ? Math.floor(args.limit) : FEED_DEFAULT;
  return Math.min(Math.max(n, 1), FEED_MAX);
}

/** `feed`: jüngste Beiträge und Freigaben; mit `shareId` stattdessen dessen Kommentare. */
export async function feedMcp(userId: string, args: Args): Promise<McpResult> {
  return guarded('feed', async () => {
    const group = await resolveMemberGroup(userId, args);
    if (!group) return { error: NOT_MEMBER };

    const shareId = str(args.shareId);
    if (shareId) {
      const outcome = await listShareComments({ groupId: group.id, shareId, userId });
      if ('message' in outcome) return { error: outcome.message };
      if (outcome.data.length === 0) return { ok: true, note: 'Noch keine Kommentare.' };
      const lines = outcome.data.map(
        (c) =>
          `- ${c.authorName} (${c.createdAt.slice(0, 10)}${c.parentId ? ', Antwort' : ''}): ${c.body.replace(/\s+/g, ' ')} (commentId=${c.id})`
      );
      return {
        ok: true,
        note: `Kommentare im Projekt „${group.name}":\n${embedUntrusted('projekt_dokumente', lines.join('\n'))}`,
      };
    }

    const buckets = await hydrateGroupContent(group.id, userId);
    const all = toEntries(buckets as unknown as Record<string, Record<string, unknown>[]>);
    if (all.length === 0) return { ok: true, note: `Im Projekt „${group.name}" ist noch nichts.` };
    const shown = all.slice(0, feedLimit(args));
    const head =
      all.length > shown.length
        ? `Die ${shown.length} neuesten von ${all.length} Einträgen im Projekt „${group.name}":`
        : `Einträge im Projekt „${group.name}":`;
    return {
      ok: true,
      note: `${head}\n${embedUntrusted('projekt_dokumente', shown.map(entryLine).join('\n'))}\nKommentare lesen: feed mit shareId; kommentieren: comment mit shareId.`,
    };
  });
}

/** `post`: Textbeitrag (ohne Dateien) — zweistufig, Rechte prüft `createGroupPost`. */
export async function postMcp(userId: string, args: Args): Promise<McpResult> {
  return guarded('post', async () => {
    const body = str(args.body);
    if (!body) return { error: 'post braucht body (den Text des Beitrags).' };
    const group = await resolveMemberGroup(userId, args);
    if (!group) return { error: NOT_MEMBER };

    if (args.confirm !== true) {
      return {
        needsConfirmation: true,
        note: `Diesen Beitrag im Projekt „${group.name}" veröffentlichen? Alle Mitglieder werden benachrichtigt.\n\n${body}\n\nFrage die Person und rufe post erst mit confirm=true erneut auf.`,
      };
    }
    const outcome = await createGroupPost({
      groupId: group.id,
      userId,
      authorName: await authorNameOf(userId),
      body,
      files: [],
    });
    if ('message' in outcome) return { error: outcome.message };
    return { ok: true, note: `Beitrag im Projekt „${group.name}" veröffentlicht.` };
  });
}

/** `comment`: Kommentar zu einem Beitrag oder einer Freigabe (shareId aus feed). */
export async function commentMcp(userId: string, args: Args): Promise<McpResult> {
  return guarded('comment', async () => {
    const body = str(args.body);
    const shareId = str(args.shareId);
    if (!body || !shareId) return { error: 'comment braucht shareId (aus feed) und body.' };
    const group = await resolveMemberGroup(userId, args);
    if (!group) return { error: NOT_MEMBER };

    if (args.confirm !== true) {
      return {
        needsConfirmation: true,
        note: `Diesen Kommentar im Projekt „${group.name}" abgeben? Beteiligte werden benachrichtigt.\n\n${body}\n\nFrage die Person und rufe comment erst mit confirm=true erneut auf.`,
      };
    }
    const parentId = str(args.parentId);
    const outcome = await createShareComment({
      groupId: group.id,
      shareId,
      userId,
      body,
      parentId: parentId || null,
      authorName: await authorNameOf(userId),
    });
    if ('message' in outcome) return { error: outcome.message };
    return { ok: true, note: `Kommentar im Projekt „${group.name}" gespeichert.` };
  });
}

/** `aufgaben`: offene Karten des Aufgaben-Boards. */
export async function aufgabenMcp(userId: string, args: Args): Promise<McpResult> {
  return guarded('aufgaben', async () => {
    const group = await resolveMemberGroup(userId, args);
    if (!group) return { error: NOT_MEMBER };
    const board = await loadProjectTaskBoard(group.id, userId);
    if (!board.board) {
      return { ok: true, note: `Das Projekt „${group.name}" führt kein Aufgaben-Board.` };
    }
    return { ok: true, note: formatProjectTaskBoard(board).trim() };
  });
}

/**
 * `aufgabe_setzen`: eine neue Karte auf dem Aufgaben-Board. Erledigen oder
 * Ändern einzelner Karten gibt es auf Dienstebene nicht (nur über das Board
 * selbst), deshalb nur Anlegen. Schreibrecht prüft `addCardDirect`.
 */
export async function aufgabeSetzenMcp(userId: string, args: Args): Promise<McpResult> {
  return guarded('aufgabe_setzen', async () => {
    const title = str(args.title);
    if (!title) return { error: 'aufgabe_setzen braucht title.' };
    const group = await resolveMemberGroup(userId, args);
    if (!group) return { error: NOT_MEMBER };
    // addCardDirect prüft nur das Board-Schreibrecht; ein archiviertes Projekt ist
    // im Web schreibgeschützt, also auch hier.
    const viewer = await findViewer(getPostgresInstance(), group.id, userId);
    if (viewer?.isArchived) return { error: ARCHIVED_PROJECT_READ_ONLY };
    const board = await loadProjectTaskBoard(group.id, userId, 1);
    if (!board.board) {
      return { error: `Das Projekt „${group.name}" führt kein Aufgaben-Board.` };
    }
    if (args.confirm !== true) {
      return {
        needsConfirmation: true,
        note: `Aufgabe „${title}" auf dem Board „${board.board.title}" im Projekt „${group.name}" anlegen? Frage die Person und rufe aufgabe_setzen erst mit confirm=true erneut auf.`,
      };
    }
    const description = str(args.description);
    const dueDate = str(args.dueDate);
    return addCardDirect(userId, {
      boardId: board.board.id,
      title,
      ...(description ? { description } : {}),
      ...(dueDate ? { dueDate } : {}),
    });
  });
}
