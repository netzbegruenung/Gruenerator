/**
 * Personal-data resource tools for the agentic chat loop.
 *
 * These turn the assistant into a front door to the user's OWN content — their
 * documents, boards, tasks, notebooks, groups and media — for both reading AND
 * light management (rename, move a card, set a due date, share to a group…).
 * Following the MCP-resource shape, each domain is ONE tool taking a flat
 * `action` enum; this keeps Mistral's catalog small (~one tool per domain)
 * instead of ~25 per-verb tools. Narrow on `args.action` (no destructuring).
 *
 * Access model:
 *   - Reads reuse the existing user-scoped services (same owned/shared/group
 *     predicates as the REST endpoints) → a tool can never surface another
 *     user's content. Lists return `{ results: [{title,url,snippet}] }`, the
 *     shape the frontend registry lifts into a clickable citation list.
 *   - Mutations that add to shared state or expose content (add_card, share)
 *     go through the EXISTING confirm_action flow (preview → confirm →
 *     confirmController.executeAction), reusing `modify_board` / `share_doc`.
 *   - Additive/reversible edits (rename, card field edits) run directly with a
 *     write-access check; deletes use a two-step confirm (the model must re-call
 *     with confirm=true only after the person agrees).
 *
 * The `notebooks` tool moved to `notebookTools.ts` and `groups` to
 * `groupTools.ts` (09/2026) when they grew past list/rename/delete; both reuse
 * the exported helpers below (`ground*`, `makeRow`, `refuseForbiddenAction`).
 *
 * userId comes off the shared `state.agentConfig?.userId` (set in streamContext).
 * SSE cards, timeout, truncation and step recording are layered on by
 * wrapToolsForLoop — these factories only implement data access + confirm emit.
 */
import {
  fieldTypeSchema,
  type BoardOp,
  type CommentBlock,
  viewLayoutSchema,
  WHITEBOARD_NOTE_COLORS,
  WHITEBOARD_NOTES_MAX,
} from '@gruenerator/contracts';
import { isKiImage } from '@gruenerator/shared/media-library/contentOrigin';
import {
  BOARD_COLUMN_COLORS,
  BOARD_FIELD_IDS,
  BOARD_STATUS_FIELD_ID,
  boardAssigneeUserIds,
  boardStatusOptions,
  buildChatThreadSlug,
  getBoardDoneStatusId,
  parseBoardChecklists,
  parseBoardLinkedDocs,
  resolveBoardStatusId,
  type BoardAssignee,
  type BoardAssigneeChange,
  type NewBoardCard,
} from '@gruenerator/shared/utils';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { artifactsFromTurn } from '../../../agents/langgraph/ChatGraph/nodes/artifactInventory.js';
import {
  ARTIFACT_NOUN_BY_KIND,
  forbidsPersistentAction,
  type ForbiddableArtifact,
} from '../../../agents/langgraph/ChatGraph/nodes/fastPathGuards.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { checkBoardAccess } from '../../../services/boards/boardAccess.js';
import {
  BoardCommentError,
  createBoardComment,
  listBoardComments,
} from '../../../services/boards/boardComments.js';
import {
  BoardCardError,
  addWhiteboardNotes,
  applyBoardLiveOps,
  updateBoardCard,
} from '../../../services/boards/boardLiveWrites.js';
import {
  FIELD_IDS,
  renameBoard,
  resolveStatusId,
  listUserBoards,
  loadBoardState,
  resolveCardDisplay,
  type BoardState,
} from '../../../services/boards/BoardService.js';
import {
  listActiveProjectMemberIds,
  listAssignableMembers,
  matchAssignee,
} from '../../../services/boards/cardAssignees.js';
import { recordAssignment } from '../../../services/boards/cardAssignmentNotifications.js';
import { CANVAS_SUBTYPE } from '../../../services/canvas/canvasRepository.js';
import {
  trashCollaborativeDocument,
  type QueryRunner,
} from '../../../services/docs/CollaborativeDocumentService.js';
import { OFFICE_SUBTYPES } from '../../../services/docs/constants.js';
import { findGroups } from '../../../services/groups/groupQueries.js';
import { USER_VISIBLE_SHARE_STATUSES } from '../../../services/sharedMediaFilters.js';
import { getSharedMediaService } from '../../../services/sharedMediaService.js';
import { STUDIO_ASSET_SHARE_DELETE_MESSAGE } from '../../../services/studioAssets/studioAssetShare.js';
import { getSubtitlerProjectService } from '../../../services/subtitler/ProjectService.js';
import { getReelTranscript, reelUrl, searchReels } from '../../../services/subtitler/reelSearch.js';
import { toUserFacingMessage } from '../../../utils/errors/index.js';
import { isUuid } from '../../../utils/params.js';
import { formatShortGermanDate } from '../../../utils/stringUtils.js';
import {
  listUserDocuments,
  officeKindLabel,
  officeSnippet,
  officeUrl,
  searchOfficeContent,
} from '../../docs/docsSearch.js';
import {
  aggregateRecentActivity,
  type RecentActivityItem,
} from '../../workplace/recentActivityController.js';
import { hasWriteAccess } from '../confirmController.js';
import { maybeRunHeadlessDirectWrite } from '../services/agenticLoop/headlessDirectWrite.js';
import {
  readArtifactContent,
  subtypeToReadKind,
  ArtifactNotReadableError,
  type ArtifactReadKind,
} from '../services/artifactReader.js';
import { awaitingConfirmation } from '../services/awaitingConfirmation.js';
import { emitToolConfirmAction, newActionId } from '../services/confirmActionService.js';
import { extractTextContent } from '../services/messageHelpers.js';
import {
  recallPastChats,
  getThreadRecallContext,
  listRecentThreads,
  resolveSpaceThreadIds,
} from '../services/pastChatRecallService.js';
import { markIfFromPrivateThreads } from '../services/privateTurn.js';

import { confirmGate } from './confirmGate.js';
import { leeresErgebnis, werkzeugFehler } from './toolFailure.js';

import type {
  ChatGraphState,
  PendingAction,
  SearchResult,
  ThreadToolContext,
} from '../../../agents/langgraph/ChatGraph/types.js';
import type { SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';
import type { SSEWriter } from '../services/sseHelpers.js';

/** Context every resource tool closes over. */
export interface PersonalToolCtx {
  state: ChatGraphState;
  sse: SSEWriter;
  threadId: string | null;
  /** Per-turn source registry — MUST be fed so the split-mode synth model (which
   *  never sees tool return values, only `renderAll()`) can ground its answer. */
  sourceRegistry: SourceRegistry;
}

/**
 * A turn that rules out persistent changes must not get one offered — not even
 * behind a confirm card, and not by a tool.
 *
 * The classifier-level gate (chatGraphContractRouter) cannot reach this path:
 * inside the agentic loop the MODEL picks the action. Observed live, it picked
 * `add_card` on a turn whose entire instruction was "merke dir das und antworte
 * mit „D2 gespeichert"" — and offered to add a Kanban task nobody mentioned.
 *
 * Returns an error the model can read, rather than a silent no-op: a swallowed
 * refusal would leave it announcing a confirmation that was never emitted.
 */
export function refuseForbiddenAction(
  state: ChatGraphState,
  family?: ForbiddableArtifact
): { error: string } | null {
  const lastUser = [...(state.messages ?? [])].reverse().find((m) => m.role === 'user');
  const text = lastUser ? extractTextContent(lastUser.content) : '';
  if (!forbidsPersistentAction(text, family ? ARTIFACT_NOUN_BY_KIND[family] : undefined)) {
    return null;
  }
  return {
    error:
      'Diese Nachricht schließt Änderungen aus — es wurde nichts vorbereitet. Antworte nur im Chat.',
  };
}

/**
 * Register grounding lines into the per-turn source registry. Critical for split
 * mode: the synthesizer model has no tools and reads ONLY the rendered sources,
 * so a tool that merely returns `{ results }` is invisible to it (observed live:
 * "keine Aufgabenlisten liegen mir vor" while the tool had returned taskCount=1).
 */
export function ground(
  reg: SourceRegistry,
  items: Array<{ title: string; content: string; url?: string }>
): void {
  if (items.length === 0) return;
  reg.register(
    items.map((i): SearchResult => ({
      source: 'eigene-inhalte',
      title: i.title,
      content: i.content,
      ...(i.url ? { url: i.url } : {}),
    })),
    // Eigene Inhalte sind Bestand der Person, keine Recherche: 20 Boards oder
    // Treffer in früheren Chats sperrten sonst per search_budget die Websuche,
    // wie es eine 20-zeilige Notebook-Liste live tat (Review #3800).
    { inventory: true }
  );
}

/** Grounding lines from clickable result rows (list/search actions). */
export function groundRows(reg: SourceRegistry, rows: ResultRow[]): void {
  ground(
    reg,
    rows.map((r) => ({ title: r.title, content: rowContent(r), ...(r.url ? { url: r.url } : {}) }))
  );
}

/**
 * Wie `groundRows`, aber jede Zeile als ganze Notebook-Quelle (`documentId` =
 * `ref`). Nur so teilt sie die Zitatnummer mit Fundstellen derselben Quelle aus
 * find/grep/cite, statt eine zweite zu bekommen (#3626).
 */
export function groundSourceRows(
  reg: SourceRegistry,
  rows: ResultRow[],
  collectionId: string
): void {
  reg.register(
    rows.map((r): SearchResult => ({
      source: 'notebook',
      title: r.title,
      content: rowContent(r),
      url: r.url,
      documentId: r.ref ?? r.url,
      collectionId,
    })),
    { inventory: true }
  );
}

function rowContent(r: ResultRow): string {
  return [r.type, r.title, r.snippet].filter(Boolean).join(' — ');
}

/**
 * A single status/outcome line (write actions, confirmations, empty results).
 *
 * Routed to `reg.note`, NOT `reg.register`: these lines exist so the split-mode
 * synth can say what happened, and they are not retrieved material. Registering
 * them as sources meant they were persisted as the turn's `searchResults` — a
 * later "mach ein PDF draus" was then briefed with a Kanban confirmation as the
 * only research in scope and built the whole document out of it.
 */
export function groundNote(reg: SourceRegistry, title: string, content: string): void {
  reg.note(title, content);
}

/** A clickable result row — the frontend registry lifts `{ title, url }` into a citation list. */
export interface ResultRow {
  title: string;
  url: string;
  snippet?: string;
  type?: string;
  /** Opaque handle for follow-up actions (e.g. media delete needs the share token). */
  ref?: string;
  /** What `read_artifact` takes to open this row. Before these fields the id sat
   *  only inside `url` (`/office/<id>`) and `type` was a German label the
   *  reader's `kind` enum does not accept — the model had to cut a UUID out of
   *  a path and translate „Präsentation" into `presentation`. */
  id?: string;
  kind?: ArtifactReadKind;
  /** Letzte Änderung als TT.MM.JJJJ. Ohne das Feld nahm das Modell bei
   *  gleichnamigen Dokumenten ein Datum aus dem TEXT („24. Mai") für das Datum
   *  des Dokuments (#5140). */
  geaendert?: string;
}

/** `{ geaendert }` für eine Zeile, leer ohne gültiges Datum. */
export function changedAt(value: Date | string | null): { geaendert?: string } {
  if (value == null) return {};
  const date = formatShortGermanDate(value);
  return date === 'unbekannt' ? {} : { geaendert: date };
}

/** Build a row, omitting empty optionals (exactOptionalPropertyTypes: no `undefined`). */
export function makeRow(
  title: string,
  url: string,
  type: string,
  snippet?: string | null,
  ref?: string
): ResultRow {
  return {
    title: title || '(ohne Titel)',
    url,
    type,
    ...(snippet ? { snippet } : {}),
    ...(ref ? { ref } : {}),
  };
}

/** So viele Dokumente der Person werden bei id-Aktionen durchsucht. */
const OWNED_LOOKUP_WINDOW = 200;

export const NO_SESSION = 'Keine Nutzer-Sitzung — diese Aktion braucht eine angemeldete Person.';

export function requireUserId(state: ChatGraphState): string | null {
  return state.agentConfig?.userId ?? null;
}

// ---------------------------------------------------------------------------
// find_content — cross-domain read over the user's own stuff
// ---------------------------------------------------------------------------

/**
 * Ids from OTHER conversations offered in this loop, none chosen yet — shared
 * by `find_content` and `read_artifact`, both built on the loop's one ctx.
 * Telling the model "lies keins auf Verdacht" was not enough: it read the first
 * candidate 4 of 5 times live, and `find_content` action="recent" hands out the
 * same foreign ids `read_artifact` withholds — the route #5134 took. The choice
 * comes back only through `ask_human`, whose answer resumes as a fresh loop
 * with a fresh ctx (clarificationResume), so a read of one of these ids in THIS
 * loop is by construction a guess. Search hits are not added: there the person
 * named the term.
 */
const unchosenForeignByLoop = new WeakMap<PersonalToolCtx, Set<string>>();

function unchosenForeignOf(ctx: PersonalToolCtx): Set<string> {
  let ids = unchosenForeignByLoop.get(ctx);
  if (!ids) {
    ids = new Set();
    unchosenForeignByLoop.set(ctx, ids);
  }
  return ids;
}

/** Refs of the artifacts this conversation has produced, this turn included. */
function threadArtifactRefs(state: ChatGraphState): Set<string> {
  return new Set(
    [...artifactsFromTurn(state), ...(state.threadArtifacts ?? [])].flatMap((a) =>
      a.ref ? [a.ref] : []
    )
  );
}

/** The kind `read_artifact` reads a recent-activity item as — null for images,
 *  videos and canvases, which carry no text to read back. */
function readKindOfRecent(it: RecentActivityItem): ArtifactReadKind | null {
  if (it.type === 'doc') return subtypeToReadKind(it.documentType ?? null);
  if (it.type === 'board') return 'board';
  return null;
}

/**
 * Notebooks are deliberately NOT part of this tool, and the description says so
 * out loud. Both paths below are Postgres-backed: `searchOfficeContent` reads
 * `collaborative_documents` (office subtypes only) and `aggregateRecentActivity`
 * aggregates docs/boards/images/reels/canvases. A notebook lives in Qdrant and
 * is reached through `notebooks` (list/get/search) in `notebookTools.ts`.
 *
 * The description named Notebooks until #3345 — a leftover from before the
 * notebook actions moved out of this file — so "such in meinen Notebooks nach X"
 * landed here and got a confidently empty answer. Do not put the word back
 * without wiring a notebook source in: the obvious candidate
 * `searchUserNotebookCollections` matches only name and description, so it finds
 * notebooks BY title, it does not search their content.
 */
export function makeFindContentTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Durchsucht die EIGENEN Inhalte der angemeldeten Person (Dokumente, Boards, Tabellen, Präsentationen sowie Reels/untertitelte Videos) oder listet die zuletzt bearbeiteten. Reels werden dabei auch nach ihrem gesprochenen Untertitel-Inhalt durchsucht.

NUTZE WENN nach eigenen Inhalten gefragt wird ("zeig mir meine Dokumente", "finde mein Klima-Board", "woran habe ich zuletzt gearbeitet"). Den INHALT eines Treffers liest 'read_artifact' (id und kind stehen im Treffer); für Detailfragen zu EINEM Board/Dokument nutze 'documents' oder 'boards_tasks'. Frühere CHATS durchsucht 'search_threads', nicht dieses Werkzeug. Für das VOLLE Transkript eines Reels (z. B. um eine Caption zu schreiben) nutze 'media' mit action="transcript". NOTEBOOKS erreicht dieses Werkzeug NICHT — zum Auflisten, Ansehen und inhaltlichen Befragen eines Notebooks nutze 'notebooks'.

DATUM: "geaendert" ist das Datum der letzten Änderung. Tragen mehrere Treffer denselben Titel, unterscheide sie daran — ein Datum im Textauszug ist Inhalt, nicht das Datum des Dokuments.`,
    // Eine Suche ohne Begriff scheitert hier am Schema statt in `execute`: nur
    // dort entsteht eine Karte, und die zeigte der Person einen Fehlschlag, den
    // das Modell im nächsten Schritt selbst korrigierte (#3932, „und zu Solar?").
    inputSchema: z
      .object({
        action: z.enum(['search', 'recent']),
        query: z.string().optional().describe('Suchbegriff (Pflicht bei action="search")'),
        scope: z
          .enum(['project', 'all'])
          .optional()
          .describe(
            'search: "project" = nur Inhalte des Projekts dieses Chats (Standard im Projekt-Chat), "all" = alle eigenen Inhalte samt Reels'
          ),
        limit: z.number().int().min(1).max(30).default(15),
      })
      .superRefine((input, ctx) => {
        if (input.action === 'search' && !input.query?.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['query'],
            message:
              'action="search" braucht query mit dem Suchbegriff — bei einer Anschlussfrage („und zu Solar?") das neue Thema.',
          });
        }
      }),
    execute: async ({ action, query, scope, limit }) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };

      if (action === 'search') {
        const q = (query ?? '').trim();
        if (!q) return { error: 'Für die Suche wird ein Suchbegriff benötigt.' };
        // Im Projekt-Chat sucht „finde das Dokument" im Projekt. Reels lassen sich
        // nicht in ein Projekt teilen; sie kommen nur mit `scope: 'all'`.
        const groupId = scope === 'all' ? null : (state.project?.id ?? null);
        const [hits, reelHits] = await Promise.all([
          // Canvas dazu: Präsentationen aus dem Chat sind Canvas-Zeilen ohne
          // `content`, sie treffen also nur über den Titel — ohne den Subtyp
          // fand die Suche sie gar nicht, während "recent" sie zeigte.
          searchOfficeContent(userId, q, {
            limit,
            groupId,
            subtypes: [...OFFICE_SUBTYPES, CANVAS_SUBTYPE],
          }),
          groupId ? Promise.resolve([]) : searchReels(userId, q, Math.min(limit, 5)),
        ]);
        const scopeNote = groupId
          ? 'Nur Inhalte dieses Projekts durchsucht; scope="all" sucht in allen eigenen Inhalten samt Reels.'
          : null;
        const results = [
          ...hits.map((h) => ({
            ...makeRow(
              h.title,
              officeUrl(h.document_subtype, h.id),
              officeKindLabel(h.document_subtype, h.content),
              officeSnippet(h.document_subtype, h.content)
            ),
            id: h.id,
            kind: subtypeToReadKind(h.document_subtype),
            ...changedAt(h.updated_at),
          })),
          ...reelHits.map((r) => makeRow(r.title, r.url, 'Reel', r.snippet, `reel:${r.id}`)),
        ];
        groundRows(sourceRegistry, results);
        // Ein echtes Leer sagt, wonach gesucht wurde; ein volles Limit, dass es mehr geben kann.
        if (results.length === 0) {
          return {
            ...leeresErgebnis({
              filter: `Suchbegriff „${q}“ in Docs, Präsentationen, Tabellen, Boards und Reels (hochgeladene Dateien und Notebooks sind ausgenommen — dafür 'documents' bzw. 'notebooks')`,
              hinweis: scopeNote
                ? `Versuche ein kürzeres oder anderes Stichwort. ${scopeNote}`
                : 'Versuche ein kürzeres oder anderes Stichwort',
            }),
            results,
          };
        }
        return {
          resultCount: results.length,
          results,
          ...(scopeNote ? { note: scopeNote } : {}),
          ...(hits.length >= limit
            ? {
                hinweis: `Es gibt eventuell mehr als die ${hits.length} gezeigten Treffer; grenze mit einem genaueren Suchbegriff ein.`,
              }
            : {}),
        };
      }

      const items = await aggregateRecentActivity(userId, limit);
      const ownRefs = threadArtifactRefs(state);
      const unchosenForeign = unchosenForeignOf(ctx);
      const results = items.map((it) => {
        // Bilder, Videos und Canvas haben keinen Text für read_artifact.
        const kind = readKindOfRecent(it);
        if (kind && !ownRefs.has(it.id)) unchosenForeign.add(it.id);
        return {
          ...makeRow(it.title, it.href, it.documentType ?? it.type, it.content),
          ...changedAt(it.date),
          ...(kind && { id: it.id, kind }),
        };
      });
      groundRows(sourceRegistry, results);
      return { resultCount: results.length, results };
    },
  });
}

// ---------------------------------------------------------------------------
// search_threads — recall the user's OWN past chats (Space-aware)
// ---------------------------------------------------------------------------

/** Resolve the current thread's home Space (group_id), or null. */
async function getCurrentSpaceId(threadId: string | null, userId: string): Promise<string | null> {
  if (!threadId) return null;
  try {
    const rows = (await getPostgresInstance().query(
      `SELECT group_id FROM chat_threads WHERE id = $1::uuid AND deleted_at IS NULL AND user_id = $2 LIMIT 1`,
      [threadId, userId]
    )) as Array<{ group_id: string | null }>;
    return rows[0]?.group_id ?? null;
  } catch {
    return null;
  }
}

export function makeSearchThreadsTool(ctx: PersonalToolCtx): Tool {
  const { state, threadId, sourceRegistry } = ctx;
  return tool({
    description: `Durchsucht die FRÜHEREN CHATS der angemeldeten Person (nicht Dokumente — dafür 'find_content'). Findet, was in vergangenen Unterhaltungen besprochen wurde, per Stichwort + Bedeutung.

NUTZE WENN nach früheren Gesprächen gefragt wird ("worüber haben wir letztens gesprochen", "such in diesem Projekt", "was hatten wir zu X besprochen").
- Ohne query: listet die zuletzt aktiven Chats (für "worüber haben wir zuletzt gechattet").
- scope="space": nur die Chats des aktuellen Projekts durchsuchen (Standard, wenn der Chat in einem Projekt liegt).
- scope="all": alle eigenen Chats durchsuchen.
- action="read": den Verlauf EINES Threads lesen (threadId aus einem Suchergebnis) — seine Zusammenfassung oder die letzten 10 Nachrichten, höchstens 4.000 Zeichen.`,
    inputSchema: z.object({
      action: z.enum(['search', 'read']).default('search'),
      query: z
        .string()
        .optional()
        .describe('Suchbegriff (bei action="search"); weglassen für die zuletzt aktiven Chats'),
      scope: z.enum(['space', 'all']).default('space'),
      threadId: z.string().optional().describe('Thread-ID zum Lesen (bei action="read")'),
      limit: z.number().int().min(1).max(10).default(5),
    }),
    execute: async ({ action, query, scope, threadId: readThreadId, limit }) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };

      if (action === 'read') {
        if (!readThreadId) return { error: 'Zum Lesen wird eine threadId benötigt.' };
        const ctxData = await getThreadRecallContext(readThreadId, userId);
        if (!ctxData) return { error: 'Thread nicht gefunden oder kein Zugriff.' };
        await markIfFromPrivateThreads(ctx, [readThreadId]);
        // Real retrieved material (a past conversation), not an outcome line —
        // this one IS a source and stays citable.
        ground(sourceRegistry, [
          { title: ctxData.title || 'Früherer Chat', content: ctxData.transcript },
        ]);
        return {
          title: ctxData.title,
          updatedAt: ctxData.updatedAt,
          transcript: ctxData.transcript,
        };
      }

      const q = (query ?? '').trim();

      // Space scope: restrict to the sibling threads of the current Space.
      let threadIds: string[] | undefined;
      if (scope === 'space') {
        const spaceId = await getCurrentSpaceId(threadId, userId);
        if (spaceId) {
          const siblings = await resolveSpaceThreadIds(spaceId, userId);
          // Only scope on a successful lookup — a failed one would restrict the
          // search to zero threads and report "nothing found" for a full Space.
          if (siblings.ok) threadIds = siblings.threads.map((s) => s.id);
        }
        // No space (or a failed lookup) → unscoped (all-chats) recall.
      }

      const scopeOpts = {
        limit,
        ...(threadId != null && { excludeThreadId: threadId }),
        ...(threadIds != null && { threadIds }),
      };
      // No search term → the most recent chats. "Worüber haben wir zuletzt
      // gechattet" has no keyword; erroring here sent the loop into a retry
      // that the near-duplicate guard then blocked.
      const hits = q
        ? await recallPastChats(userId, q, scopeOpts)
        : await listRecentThreads(userId, scopeOpts);
      await markIfFromPrivateThreads(
        ctx,
        hits.map((h) => h.threadId)
      );
      const results = hits.map((h) =>
        makeRow(
          h.threadTitle || 'Früherer Chat',
          h.threadSlugSuffix
            ? `/chat/${buildChatThreadSlug(h.threadTitle, h.threadSlugSuffix)}`
            : `/chat/${h.threadId}`,
          'Chat',
          h.snippet,
          h.threadId
        )
      );
      groundRows(sourceRegistry, results);
      // Der Standard `space` greift nur in einem Space; ohne Angabe hielte das
      // Modell eine Space-Suche ohne Treffer für eine Suche über alle Chats.
      return {
        resultCount: results.length,
        results,
        durchsucht:
          threadIds != null
            ? 'nur die Chats dieses Projekts (scope="all" durchsucht alle eigenen Chats)'
            : 'alle eigenen Chats',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// documents — list/get + rename/delete/share_to_group
// ---------------------------------------------------------------------------

export function makeDocumentsTool(ctx: PersonalToolCtx): Tool {
  const { state, sse, threadId, sourceRegistry } = ctx;
  return tool({
    description: `Zugriff auf die EIGENEN Dokumente, Tabellen und Präsentationen (nicht Boards — dafür 'boards_tasks').

NUTZE FÜR: eigene Dokumente auflisten (list), Titel, Art und Link eines Dokuments per id holen (get — den INHALT liest read_artifact), umbenennen (rename), löschen (delete), mit einem Projekt teilen (share_to_group). Umbenennen wirkt sofort; Löschen und Teilen werden der Person zur Bestätigung angezeigt. Um das GERADE ERSTELLTE Dokument zu teilen, share_to_group nur mit groupName aufrufen (id weglassen).`,
    inputSchema: z.object({
      action: z.enum(['list', 'get', 'rename', 'delete', 'share_to_group']),
      id: z
        .string()
        .optional()
        .describe(
          'Dokument-ID (get/rename/delete/share; bei share weglassen für das zuletzt erstellte Dokument)'
        ),
      title: z.string().optional().describe('Neuer Titel (nur bei action="rename")'),
      groupName: z.string().optional().describe('Zielprojekt (nur bei action="share_to_group")'),
      // Docs, Tabellen, Boards sind zum gemeinsamen Weiterschreiben da: im
      // Projekt standardmäßig bearbeitbar, wie die Teilen-Absicht im Chat und
      // „Neu im Projekt anlegen" (`createInGroup`). Nur lesen auf Wunsch.
      permission: z
        .enum(['viewer', 'editor'])
        .default('editor')
        .describe('editor = Mitglieder bearbeiten mit (Standard), viewer = nur lesen'),
      confirm: z
        .boolean()
        .default(false)
        .describe('Nur bei delete: erst true setzen, nachdem die Person zugestimmt hat.'),
      limit: z.number().int().min(1).max(30).default(15),
    }),
    execute: async ({ action, id, title, groupName, permission, confirm, limit }) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const db = getPostgresInstance();

      if (action === 'list') {
        const docs = await listUserDocuments(userId, limit);
        const results = docs.map((d) => ({
          ...makeRow(
            d.title,
            officeUrl(d.document_subtype, d.id),
            officeKindLabel(d.document_subtype)
          ),
          id: d.id,
          kind: subtypeToReadKind(d.document_subtype),
          ...changedAt(d.updated_at),
        }));
        groundRows(sourceRegistry, results);
        // Eine volle Liste ist eine Auswahl der neuesten, keine Gesamtmenge.
        return {
          resultCount: results.length,
          results,
          ...(results.length >= limit
            ? {
                hinweis: `Die ${limit} zuletzt bearbeiteten Dokumente; es kann mehr geben (limit bis 30, oder find_content mit einem Suchbegriff).`,
              }
            : {}),
        };
      }

      // The remaining actions all target one document — resolve within the caller's set.
      const owned = await listUserDocuments(userId, OWNED_LOOKUP_WINDOW);
      const match = id ? owned.find((d) => d.id === id) : undefined;
      // „Nicht gefunden" nur behaupten, wo die Liste vollständig war: bei einem
      // vollen Fenster kann ein älteres Dokument existieren, das wir nie gesehen haben.
      const nichtGefunden = () =>
        werkzeugFehler({
          art: 'nicht_gefunden',
          ursache: id
            ? owned.length >= OWNED_LOOKUP_WINDOW
              ? `Das Dokument ist nicht unter deinen neuesten ${OWNED_LOOKUP_WINDOW} zu finden (ältere wurden nicht geprüft)`
              : 'Das Dokument gibt es unter deinen Dokumenten nicht'
            : 'Es wurde keine id übergeben',
          naechsterSchritt:
            'Nimm die id aus der Liste (documents list) oder aus find_content, sie steckt in der url',
        });

      if (action === 'get') {
        if (!match) return nichtGefunden();
        const url = officeUrl(match.document_subtype, match.id);
        const kind = officeKindLabel(match.document_subtype);
        ground(sourceRegistry, [{ title: match.title, content: `${kind}: ${match.title}`, url }]);
        return {
          document: {
            title: match.title,
            url,
            type: kind,
            id: match.id,
            kind: subtypeToReadKind(match.document_subtype),
          },
          hinweis:
            'Das sind nur Titel, Art und Link. Den Inhalt liest read_artifact mit id und kind.',
        };
      }

      if (action === 'rename') {
        if (!id || !title?.trim()) return { error: 'rename braucht id und title.' };
        if (!(await hasWriteAccess(id, userId))) {
          return { error: 'Keine Berechtigung, dieses Dokument umzubenennen.' };
        }
        await db.query(
          'UPDATE collaborative_documents SET title = $1, updated_at = NOW() WHERE id = $2',
          [title.trim(), id]
        );
        const note = `Dokument in „${title.trim()}" umbenannt.`;
        groundNote(sourceRegistry, 'Umbenannt', note);
        return { ok: true, note };
      }

      if (action === 'delete') {
        if (!match) return nichtGefunden();
        const stop = confirmGate({
          state,
          threadId,
          confirm,
          question: `Soll das Dokument „${match.title}" wirklich gelöscht werden?`,
        });
        if (stop) {
          if ('note' in stop) groundNote(sourceRegistry, 'Bestätigung nötig', stop.note);
          return stop;
        }
        const runQuery: QueryRunner = <T>(sql: string, params?: unknown[]) =>
          db.query(sql, params) as Promise<T[]>;
        const result = await trashCollaborativeDocument(runQuery, match.id, userId, null);
        if (result.status !== 'ok') {
          return { error: 'Nur Eigentümer*innen können dieses Dokument löschen.' };
        }
        const note = `Dokument „${match.title}" liegt jetzt im Papierkorb.`;
        groundNote(sourceRegistry, 'Gelöscht', note);
        return { ok: true, note };
      }

      // share_to_group → build a share_doc confirm (reuses confirmController).
      // Compound "erstelle ein Dokument … und teile es mit meiner Gruppe": when
      // called WITHOUT an id, fall back to the document just created this turn
      // (persisted into state.createdDocument by the compound create tool). Read
      // it directly — no dependency on it surfacing in the fresh listUserDocuments
      // above (avoids a create→list race). Only when no id was given: an explicit
      // but unresolvable id must surface "not found", not silently redirect.
      const shareTarget = match
        ? { id: match.id, title: match.title }
        : !id && state.createdDocument
          ? { id: state.createdDocument.documentId, title: state.createdDocument.title }
          : null;
      const forbiddenShare = refuseForbiddenAction(state, 'document');
      if (forbiddenShare) return forbiddenShare;
      if (!shareTarget) return nichtGefunden();
      if (!groupName?.trim()) return { error: 'share_to_group braucht groupName.' };
      if (!threadId) return { error: 'Teilen ist in diesem Kontext nicht möglich.' };
      // Only share into groups the caller is a MEMBER of (findGroups also returns
      // public non-member groups with an empty role — never fall back to those).
      const groups = await findGroups(userId, groupName.trim(), 5);
      const group = groups.find((g) => g.role);
      if (!group) return { error: `Kein Projekt „${groupName}" gefunden, der du angehörst.` };
      const action_: PendingAction = {
        actionId: newActionId(),
        threadId,
        userId,
        title: 'Dokument teilen',
        preview: `„${shareTarget.title}" → ${group.name}`,
        createdAt: Date.now(),
        type: 'share_doc',
        payload: {
          docId: shareTarget.id,
          docTitle: shareTarget.title,
          groupId: group.id,
          groupName: group.name,
          permissionLevel: permission,
        },
      };
      await emitToolConfirmAction(sse, action_, [
        { key: 'Dokument', value: shareTarget.title },
        { key: 'Projekt', value: group.name },
        { key: 'Berechtigung', value: permission === 'editor' ? 'Bearbeiten' : 'Nur lesen' },
      ]);
      const note = `Bestätigung zum Teilen von „${shareTarget.title}" mit „${group.name}" angefordert.`;
      groundNote(sourceRegistry, 'Teilen', note);
      return awaitingConfirmation(note);
    },
  });
}

// ---------------------------------------------------------------------------
// read_artifact — open an artifact and read what is actually IN it
// ---------------------------------------------------------------------------

/** Beyond this the excerpt is cut — one artifact must not eat the whole turn. */
export const ARTIFACT_READ_CHARS = 12_000;

/** How far back `read_artifact` looks for candidates when the conversation has
 *  none of the asked kind, and how many it offers — `ask_human` takes four. */
const RECENT_LOOKBACK = 30;
const MAX_FOREIGN_CANDIDATES = 4;

const READ_KIND_NOUN: Record<ArtifactReadKind, string> = {
  doc: 'Dokument',
  board: 'Board',
  sheet: 'Tabelle',
  presentation: 'Präsentation',
  pdf: 'PDF',
  canvas: 'Canvas',
  file: 'Datei',
};

/**
 * Which inventory artifacts are readable, and as what.
 *
 * `null` for the kinds that carry no text to read back: an image and a sharepic
 * are pixels, a connector call or a research step is not an artifact at all.
 * Explicit rather than a default, so a new `ThreadToolContext['kind']` has to
 * make the decision instead of silently becoming a document.
 */
const READ_KIND_FOR_ARTIFACT: Record<ThreadToolContext['kind'], ArtifactReadKind | null> = {
  document: 'doc',
  presentation: 'presentation',
  sheet: 'sheet',
  board: 'board',
  pdf: 'pdf',
  // Eine fertige Erklärseite, kein lesbares Arbeitsdokument — kein Leser.
  explainable: null,
  image: null,
  sharepic: null,
  mcp: null,
  notebook: null,
  bundestag: null,
  abgeordnetenwatch: null,
};

/**
 * Read an artifact's CONTENT.
 *
 * Nothing in the agentic loop could do this. `documents` action="get" returns
 * `{title, url, type}` — a pointer, not the thing — and the only real reader,
 * `read_user_content`, is mounted exclusively inside the recall loop. So
 * "vergleiche das PDF und die Präsentation" was not a hard task but an
 * impossible one, and on 03.08.2026 the model answered it from nothing:
 * which slide had been fixed, that the matrix was complete. It had opened
 * neither file.
 *
 * `id` is optional on purpose. The artifacts of THIS conversation are listed to
 * the model by noun and title only (see artifactInventory) — it has no id to
 * pass. Omitting it means "the one from this conversation", resolved against
 * `threadArtifacts`; the same shape `documents` action="share_to_group" already
 * uses. With several candidates the tool lists them rather than guessing.
 */
export function makeReadArtifactTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  const unchosenForeign = unchosenForeignOf(ctx);
  return tool({
    description: `Öffnet ein eigenes Artefakt und liest seinen INHALT — Folientexte, Tabellenzellen, Dokumenttext, Board-Karten, die Texte eines Whiteboards (Notizen, Textelemente, Bereiche, Verbinder — keine Formen oder Zeichnungen; kind="board"), den Text eines erzeugten PDFs oder einer hochgeladenen Datei (auch einer, die in ein Projekt der Person geteilt ist: kind="file").

NUTZE FÜR: "was steht in der Präsentation?", "vergleiche das PDF mit den Folien", "prüfe, ob Folie 5 stimmt", "fasse mein Dokument zusammen". Ohne diesen Aufruf kennst du den Inhalt NICHT — rate ihn niemals.

"id" und "kind" stehen in jedem Treffer von 'find_content' oder 'documents' (action="list") — übernimm beide. Geht es um ein Artefakt AUS DIESEM GESPRÄCH, lass "id" weg und gib nur "kind" an.

Lange Inhalte kommen in Teilen zu ${ARTIFACT_READ_CHARS.toLocaleString('de-DE')} Zeichen. Steht im Ergebnis "weiter", rufe erneut mit "ab" auf, wenn du den Rest brauchst.`,
    inputSchema: z.object({
      kind: z
        .enum(['doc', 'board', 'sheet', 'presentation', 'pdf', 'canvas', 'file'])
        .describe('Art des Artefakts. Bei Unsicherheit: die Art aus dem Suchtreffer übernehmen.'),
      id: z
        .string()
        .optional()
        .describe(
          'ID aus einem vorherigen Suchtreffer. Weglassen für das Artefakt aus diesem Gespräch.'
        ),
      ab: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          'Zeichenposition, ab der gelesen wird — der Wert aus "weiter.ab". Weglassen für den Anfang.'
        ),
    }),
    execute: async ({ kind, id, ab }) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const noun = READ_KIND_NOUN[kind];

      let targetId = id?.trim() ?? '';
      let label: string | null = null;

      if (!targetId) {
        // `threadArtifacts` is loaded on every turn by streamContext; the
        // fresh ones of THIS turn are carried on state as they are created.
        const candidates = [...artifactsFromTurn(state), ...(state.threadArtifacts ?? [])].filter(
          (a) => a.ref && READ_KIND_FOR_ARTIFACT[a.kind] === kind
        );
        const unique = [...new Map(candidates.map((a) => [a.ref!, a])).values()];
        if (unique.length === 0) {
          // Not "go search": the old answer sent the model to find_content, it
          // took action="recent" and read the newest similar title — a document
          // from another thread, answered about with full confidence (#5134).
          // The newest one is not the meant one, so the choice goes back to the
          // person, with the candidates the tool can see.
          const recent = (await aggregateRecentActivity(userId, RECENT_LOOKBACK))
            .filter((it) => readKindOfRecent(it) === kind)
            .slice(0, MAX_FOREIGN_CANDIDATES);
          if (recent.length === 0) {
            return {
              error: `In diesem Gespräch gibt es kein Artefakt der Art „${noun}", und unter den zuletzt bearbeiteten Inhalten der Person auch nicht. Frage nach, welches ${noun} gemeint ist, oder suche mit 'find_content' (action="search") nach einem Begriff, den die Person genannt hat.`,
            };
          }
          for (const it of recent) unchosenForeign.add(it.id);
          return {
            needsChoice: true,
            note: `In diesem Gespräch gibt es kein Artefakt der Art „${noun}". Die Kandidaten unten sind die zuletzt bearbeiteten der Person aus ANDEREN Gesprächen — welches sie meint, weißt du nicht. Lies keins auf Verdacht: frage mit 'ask_human' nach (die Titel als Optionen; ohne 'ask_human' in deiner Antwort) und rufe danach mit der id auf.`,
            candidates: recent.map((it) => ({ id: it.id, title: it.title, zuletzt: it.date })),
          };
        }
        if (unique.length > 1) {
          // Guessing between two decks is how the wrong one gets "corrected".
          return {
            needsChoice: true,
            note: `Es gibt mehrere ${noun}-Artefakte in diesem Gespräch. Rufe erneut mit der passenden id auf.`,
            candidates: unique.map((a) => ({ id: a.ref, title: a.label ?? '(ohne Titel)' })),
          };
        }
        targetId = unique[0]!.ref!;
        label = unique[0]!.label ?? null;
      } else if (unchosenForeign.has(targetId)) {
        return {
          error: `Die Person hat noch nicht gesagt, welches ${noun} sie meint — dieses ist nur einer der Kandidaten aus anderen Gesprächen. Frage zuerst mit 'ask_human' nach (ohne 'ask_human' in deiner Antwort) und lies erst dann.`,
        };
      }

      let content: string | null;
      try {
        content = await readArtifactContent({ id: targetId, kind, userId });
      } catch (error) {
        // Es gibt das Artefakt, sein Text liegt nur (noch) nicht vor — ein
        // eigener Satz, kein „nicht gefunden oder leer".
        if (error instanceof ArtifactNotReadableError) return { error: toUserFacingMessage(error) };
        // A doc/board/sheet id lands in `WHERE cd.id = $2::uuid`. When the model
        // invents one, Postgres answers 22P02 and the raw SQL message went back
        // as the tool's result — "invalid input syntax for type uuid" tells the
        // model nothing it can act on, about a value it did not know was wrong.
        // Twice in one turn on 13.08.2026, both times an eight-character id the
        // model had read off OUR OWN source list (fixed at the source in
        // buildDocumentSources; this is the boundary that has to hold whatever
        // the model invents next).
        //
        // Not a pre-check: legitimate refs are not all bare UUIDs — a generated
        // PDF is addressed as `<uuid>.pdf`. Only the database gets to say that
        // an id is unusable, and only that answer is translated here.
        if (/invalid input syntax for type uuid/i.test(toUserFacingMessage(error, ''))) {
          return {
            error: `„${targetId}" ist keine gültige id. Nimm die vollständige id aus einem Treffer von 'find_content' oder 'documents' (action="list") — oder lass "id" ganz weg, wenn du das ${noun} aus DIESEM Gespräch meinst.`,
          };
        }
        // Ein Ausfall ist nie „leer": sonst antwortet das Modell ohne das Artefakt
        // so, als stünde nichts darin (dieselbe Regel wie `notebook_quellen`).
        return {
          error: toUserFacingMessage(
            error,
            `${noun} ließ sich gerade nicht lesen — das heißt nicht, dass es leer ist. Sag das der Person, statt den Inhalt zu raten.`
          ),
        };
      }
      if (!content?.trim()) {
        return {
          error: `${noun} nicht gefunden, kein Zugriff, oder es steht nichts darin.`,
        };
      }

      const start = ab ?? 0;
      if (start >= content.length) {
        return {
          error: `ab=${start} liegt hinter dem Ende — ${noun} hat ${content.length} Zeichen.`,
        };
      }
      const end = Math.min(start + ARTIFACT_READ_CHARS, content.length);
      const weiter = end < content.length ? { ab: end } : null;
      const excerpt = `${start > 0 ? '…\n' : ''}${content.slice(start, end)}${weiter ? '\n…[gekürzt]' : ''}`;
      const title = `${label ?? `${noun}-Inhalt`}${start > 0 ? ` (ab Zeichen ${start})` : ''}`;
      // Grounding, not a note: this IS retrieved material, and in split mode the
      // writer sees nothing but the rendered sources.
      ground(sourceRegistry, [{ title, content: excerpt }]);
      return {
        kind,
        title,
        content: excerpt,
        truncated: weiter != null,
        gesamtZeichen: content.length,
        ...(weiter ? { weiter } : {}),
      };
    },
  });
}

// ---------------------------------------------------------------------------
// boards_tasks — list/read + add_card, card edits, my_tasks
// ---------------------------------------------------------------------------

/** Cards the board shows: archived ones (`archivedAt`) are hidden, as in the web board. */
function activeRows(board: BoardState) {
  return board.rows.filter((r) => !r.archivedAt);
}

/** Resolve up to 50 cards from ALREADY-LOADED board state (no per-card Yjs reload). */
function collectCards(board: BoardState, rows: BoardState['rows'] = activeRows(board)) {
  return rows.slice(0, 50).map((row) => {
    const snap = resolveCardDisplay(board.fields, row);
    return {
      id: row.id,
      title: snap.cardTitle ?? '(ohne Titel)',
      status: snap.statusLabel ?? null,
      dueDate: snap.dueDate ?? null,
      assignees: snap.assigneeNames,
      labels: snap.labelNames ?? [],
      checklist: checklistProgress(row.cells[BOARD_FIELD_IDS.CHECKLIST]),
      linkedDocs: parseBoardLinkedDocs(row.cells[BOARD_FIELD_IDS.LINKED_DOCS]).length,
      ...(row.archivedAt ? { archived: true } : {}),
    };
  });
}

function checklistProgress(raw: unknown): { done: number; total: number } {
  const items = parseBoardChecklists(raw).flatMap((g) => g.items);
  return { done: items.filter((i) => i.done).length, total: items.length };
}

type AssigneeResolution =
  | { ok: true; assignee: BoardAssignee }
  | { ok: false; kind: 'ambiguous' | 'none'; result: Record<string, unknown> };

/**
 * Aus dem genannten Namen (oder einer Profil-Id) wird eine Person, die das Board
 * sehen darf. Im Projekt-Chat gehen bei Namensgleichheit die Projektmitglieder
 * vor; bleiben mehrere, entscheidet die Person — nie ein still gespeicherter Name,
 * den Tagesbriefing und Benachrichtigung nicht zuordnen können.
 */
/** „mache ich selbst": das Modell kennt den eigenen Namen der Person nicht. */
const SELF_ASSIGNEE = /^(ich|mich|mir|ich selbst|selbst|selber|me|myself)$/i;

async function resolveCardAssignee(
  boardId: string,
  query: string,
  projectId: string | null,
  selfId: string | null
): Promise<AssigneeResolution> {
  const [members, projectMembers] = await Promise.all([
    listAssignableMembers(boardId),
    projectId ? listActiveProjectMemberIds(projectId) : Promise.resolve(null),
  ]);
  const wanted = selfId && SELF_ASSIGNEE.test(query.trim()) ? selfId : query;
  const match = matchAssignee(wanted, members, projectMembers);
  if (match.kind === 'one') return { ok: true, assignee: match.assignee };
  if (match.kind === 'ambiguous') {
    return {
      ok: false,
      kind: 'ambiguous',
      result: {
        error: `„${query.trim()}" passt auf mehrere Personen.`,
        candidates: match.candidates.map((c) => ({ id: c.id, name: c.name })),
        hinweis:
          'Frag mit ask_human nach, wer gemeint ist, und ruf die Aktion dann mit der Profil-Id als assignee erneut auf.',
      },
    };
  }
  const names = members
    .map((m) => (m.display_name || m.first_name || '').trim())
    .filter(Boolean)
    .slice(0, 10);
  return {
    ok: false,
    kind: 'none',
    result: {
      error: `„${query.trim()}" kann auf diesem Board nicht zuständig sein: zuständig sein kann nur, wer das Board sieht.`,
      ...(names.length ? { zuweisbar: names } : {}),
    },
  };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const cardDraftSchema = z.object({
  title: z.string().describe('Kartentitel'),
  description: z.string().optional(),
  status: z.string().optional().describe('Spalte per Name oder ID'),
  assignee: z
    .string()
    .optional()
    .describe(
      'Name oder Profil-Id der zuständigen Person, „ich" für die Person selbst — nie zusätzlich in die Beschreibung'
    ),
  dueDate: z.string().optional().describe('Fälligkeit als YYYY-MM-DD'),
});
type CardDraft = z.infer<typeof cardDraftSchema>;

/**
 * Eine Karte für den Vorschlag: Spalte und Person aufgelöst, Termin geprüft.
 * Eine Person, die das Board nicht sieht, kippt die Karte nicht: sie wird ohne
 * Zuständige vorgeschlagen, und der Hinweis sagt dem Modell warum. Bis 12/2026
 * brach `add_card` dort ab, und das Modell schrieb „Zuständig: Maria." in die
 * Beschreibung, wo weder Tagesbriefing noch Benachrichtigung es finden.
 * Mehrdeutige Namen bleiben eine Rückfrage — raten wäre schlimmer.
 */
async function prepareCardRow(
  board: BoardState,
  draft: CardDraft,
  projectId: string | null,
  selfId: string | null
): Promise<{ row: NewBoardCard; hinweis: string | null } | { error: Record<string, unknown> }> {
  const title = draft.title.trim();
  if (!title) return { error: { error: 'Jede Karte braucht einen Titel.' } };
  // Die Karten-Id steht schon im Vorschlag: die Bestätigung ordnet Verlauf und
  // Benachrichtigung der richtigen Karte zu, und ein wiederholtes Bestätigen nach
  // einem späten Fehler schreibt dieselbe Karte nicht ein zweites Mal.
  const row: NewBoardCard = {
    id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
  };
  if (draft.status) {
    const statusId = resolveStatusId(board.fields, draft.status);
    if (!statusId) {
      const columns = boardStatusOptions(board.fields).map((o) => o.name);
      return {
        error: {
          error: `Spalte „${draft.status}" gibt es auf „${board.title}" nicht.`,
          ...(columns.length ? { spalten: columns } : {}),
        },
      };
    }
    row.status = statusId;
  }
  if (draft.description?.trim()) row.description = draft.description.trim();
  if (draft.dueDate?.trim()) {
    const due = draft.dueDate.trim();
    if (!ISO_DAY.test(due) || Number.isNaN(Date.parse(due))) {
      return {
        error: { error: `Termin „${due}" bei „${title}" ist kein Datum im Format YYYY-MM-DD.` },
      };
    }
    row.dueDate = due;
  }
  let hinweis: string | null = null;
  if (draft.assignee?.trim()) {
    const resolved = await resolveCardAssignee(board.id, draft.assignee, projectId, selfId);
    if (resolved.ok) {
      row.assignee = resolved.assignee;
    } else if (resolved.kind === 'ambiguous') {
      return { error: { ...resolved.result, karte: title } };
    } else {
      const zuweisbar = (resolved.result.zuweisbar as string[] | undefined) ?? [];
      hinweis = `„${title}": ${String(resolved.result.error)} Die Karte wird ohne Zuständige vorgeschlagen. Schreib den Namen NICHT in die Beschreibung; sag der Person, dass ${draft.assignee.trim()} das Board erst sehen muss (teilen), damit du sie zuweisen kannst.${zuweisbar.length ? ` Zuweisbar: ${zuweisbar.join(', ')}.` : ''}`;
    }
  }
  return { row, hinweis };
}

/** Zuständige und Termine für die Bestätigungskarte — die Person sieht, was gesetzt wird. */
function cardPreviewFacts(rows: NewBoardCard[]): Array<{ key: string; value: string }> {
  const people = rows
    .map((r) => (r.assignee && typeof r.assignee === 'object' ? r.assignee.name : null))
    .filter((n): n is string => typeof n === 'string' && n !== '');
  const dates = rows.map((r) => r.dueDate).filter((d): d is string => typeof d === 'string');
  return [
    ...(people.length ? [{ key: 'Zuständig', value: [...new Set(people)].join(', ') }] : []),
    ...(dates.length
      ? [{ key: 'Termin', value: [...new Set(dates)].map(formatDay).join(', ') }]
      : []),
  ];
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

type CardOpAction =
  | 'archive_card'
  | 'restore_card'
  | 'delete_card'
  | 'set_labels'
  | 'add_checklist_item'
  | 'set_checklist_item'
  | 'link_document'
  | 'unlink_document';

interface CardOpArgs {
  labels?: string[] | undefined;
  labelMode?: 'add' | 'replace' | 'remove' | undefined;
  text?: string | undefined;
  checklist?: string | undefined;
  itemId?: string | undefined;
  done?: boolean | undefined;
  documentId?: string | undefined;
}

/** The board op for a card action; `link_document` takes the title from the person's documents. */
async function buildCardOp(
  action: CardOpAction,
  cardId: string,
  args: CardOpArgs,
  userId: string
): Promise<{ op: BoardOp } | { error: string }> {
  // `text` trägt auch Kommentare (bis 4000); ein Checklistenpunkt darf höchstens 500 Zeichen haben.
  if (args.text && args.text.trim().length > 500 && action.endsWith('checklist_item')) {
    return { error: 'Ein Checklistenpunkt darf höchstens 500 Zeichen lang sein.' };
  }
  switch (action) {
    case 'archive_card':
    case 'restore_card':
    case 'delete_card':
      return { op: { op: action, cardId } };
    case 'set_labels': {
      const labels = (args.labels ?? []).map((l) => l.trim()).filter(Boolean);
      const mode = args.labelMode ?? 'add';
      if (labels.length === 0 && mode !== 'replace') {
        return { error: 'set_labels braucht labels (Namen oder Ids).' };
      }
      return { op: { op: 'set_labels', cardId, labels, mode } };
    }
    case 'add_checklist_item': {
      const text = args.text?.trim();
      if (!text) return { error: 'add_checklist_item braucht text.' };
      const checklist = args.checklist?.trim();
      return {
        op: { op: 'add_checklist_item', cardId, text, ...(checklist ? { checklist } : {}) },
      };
    }
    case 'set_checklist_item': {
      if (!args.itemId) return { error: 'set_checklist_item braucht itemId (aus get_card).' };
      if (args.done === undefined && !args.text?.trim()) {
        return { error: 'set_checklist_item braucht done oder text.' };
      }
      return {
        op: {
          op: 'set_checklist_item',
          cardId,
          itemId: args.itemId,
          ...(args.done !== undefined ? { done: args.done } : {}),
          ...(args.text?.trim() ? { text: args.text.trim() } : {}),
        },
      };
    }
    case 'link_document': {
      if (!args.documentId) return { error: 'link_document braucht documentId (aus documents).' };
      // Nur, was die Person selbst öffnen kann, und nie ein Board; der Titel kommt von dort.
      const docs = await listUserDocuments(userId, 200);
      const doc = docs.find((d) => d.id === args.documentId);
      if (!doc) {
        return {
          error:
            'Dieses Dokument gibt es unter deinen Dokumenten nicht. Hol die Id mit documents (list).',
        };
      }
      return {
        op: { op: 'link_document', cardId, documentId: doc.id, title: doc.title || 'Dokument' },
      };
    }
    case 'unlink_document':
      if (!args.documentId) return { error: 'unlink_document braucht documentId.' };
      return { op: { op: 'unlink_document', cardId, documentId: args.documentId } };
  }
}

/**
 * Board writes that go straight to the live doc without a confirm card. A background run (no
 * thread, not MCP) may only make them with the `allow_writes` opt-in of its task, like `add_card`;
 * deletes stay refused there anyway, because `confirmGate` refuses without a thread.
 * `edit_card`, `move_card`, `set_due` and `assign` predate the opt-in and stay open.
 */
const OPT_IN_BOARD_WRITES = new Set([
  'add_column',
  'update_column',
  'move_column',
  'set_done_column',
  'archive_card',
  'restore_card',
  'set_labels',
  'add_checklist_item',
  'set_checklist_item',
  'link_document',
  'unlink_document',
  'add_field',
  'add_view',
  'rename_board',
  'add_note',
]);

export function makeBoardsTasksTool(ctx: PersonalToolCtx): Tool {
  const { state, sse, threadId, sourceRegistry } = ctx;
  return tool({
    description: `Zugriff auf die EIGENEN Boards (Kanban) und deren Karten/Aufgaben. boardId/cardId stammen aus einer vorherigen Liste; im Projekt-Chat zeigen list_boards und my_tasks nur dieses Projekt (scope="all" alle).

LESEN: list_boards; get_cards (Karten und Spalten mit Kartenzahl, includeArchived auch archivierte; bei einem Whiteboard dessen Texte); get_card (Beschreibung, Labels, Checklisten mit Punkt-Ids, Dokumente); my_tasks (offene, zugewiesene; mine=false alle mit Datum oder Zuständigen, includeDone auch erledigte); list_comments.

KARTEN: add_card (bestätigt die Person; mehrere über cards in EINEM Aufruf), edit_card, move_card (auch erledigen), set_due, assign, archive_card/restore_card, set_labels, add_checklist_item/set_checklist_item, link_document/unlink_document (documentId aus documents), comment_card (zweistufig, Erwähnte werden benachrichtigt).

SPALTEN UND AUFBAU: add_column, update_column (newName/color), move_column (position, 0 = links), set_done_column (column; column "keine" = keine Erledigt-Spalte), add_field (fieldType, options bei Auswahl), add_view (layout).

WHITEBOARD: add_note legt Haftnotizen an (notes, je eine Notiz pro Eintrag; noteColor), rechts neben der letzten Notiz. Andere Whiteboard-Elemente (Stift, Formen, Verbinder) gibt es hier nicht.

BOARD: rename_board (title), share_board (groupName, permission; die Person bestätigt eine Karte).

LÖSCHEN, immer zweistufig: delete_column (mit Karten braucht es moveCardsTo), delete_card (biete archive_card als Alternative an), delete_board (danach 30 Tage im Papierkorb).

Alles andere wird sofort geschrieben.

FELDER STATT FLIESSTEXT: Zuständige gehören in assignee, Termine in dueDate (YYYY-MM-DD), die Spalte in status — nie als „Zuständig: …" oder „bis …" in die Beschreibung. Zuständig sein kann nur, wer das Board sieht.`,
    inputSchema: z.object({
      action: z.enum([
        'list_boards',
        'get_cards',
        'my_tasks',
        'add_card',
        'edit_card',
        'move_card',
        'set_due',
        'assign',
        'add_column',
        'update_column',
        'move_column',
        'set_done_column',
        'delete_column',
        'archive_card',
        'restore_card',
        'delete_card',
        'get_card',
        'set_labels',
        'add_checklist_item',
        'set_checklist_item',
        'link_document',
        'unlink_document',
        'list_comments',
        'comment_card',
        'add_field',
        'add_view',
        'rename_board',
        'share_board',
        'delete_board',
        'add_note',
      ]),
      boardId: z.string().optional(),
      cardId: z.string().optional(),
      title: z.string().optional().describe('Kartentitel (add_card/edit_card)'),
      description: z.string().optional(),
      status: z
        .string()
        .optional()
        .describe('Ziel-Spalte/Status per Name oder ID (add_card/move_card)'),
      assignee: z
        .string()
        .optional()
        .describe(
          'Name oder Profil-Id der zuständigen Person, „ich" für die Person selbst (assign/add_card)'
        ),
      assigneeMode: z
        .enum(['add', 'replace', 'remove'])
        .default('add')
        .describe(
          'assign: "add" fügt die Person hinzu (Standard), "replace" ersetzt alle Zuständigen (ohne assignee: leeren), "remove" nimmt sie heraus'
        ),
      dueDate: z
        .string()
        .optional()
        .describe('Fälligkeitsdatum ISO (YYYY-MM-DD), leer zum Entfernen'),
      cards: z
        .array(cardDraftSchema)
        .max(50)
        .optional()
        .describe(
          'add_card: mehrere Karten auf einmal (z. B. alle Aufgaben aus einem Protokoll) — EIN Aufruf, EINE Bestätigung; statt title/description/status/assignee/dueDate'
        ),
      columns: z
        .array(z.string().min(1).max(80))
        .min(1)
        .max(20)
        .optional()
        .describe('add_column: Namen der neuen Spalten, in Reihenfolge'),
      column: z
        .string()
        .optional()
        .describe(
          'update_column/move_column/set_done_column/delete_column: Spalte per Name oder Id; set_done_column mit „keine" entfernt die Erledigt-Spalte'
        ),
      newName: z.string().min(1).max(80).optional().describe('update_column: neuer Spaltenname'),
      color: z
        .enum(BOARD_COLUMN_COLORS)
        .optional()
        .describe('update_column: neue Spaltenfarbe aus der Palette'),
      position: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe('move_column: neue Position, 0 = ganz links'),
      moveCardsTo: z
        .string()
        .optional()
        .describe('delete_column: Spalte (Name oder Id), in die die Karten wandern'),
      confirm: z
        .boolean()
        .optional()
        .describe('delete_column mit Karten, delete_card: erst nach Zustimmung der Person true'),
      includeArchived: z
        .boolean()
        .optional()
        .describe('get_cards: auch archivierte Karten zeigen (mit archived: true)'),
      labels: z
        .array(z.string().min(1).max(80))
        .max(20)
        .optional()
        .describe('set_labels: Label-Namen oder -Ids; fehlende Namen werden als Label angelegt'),
      labelMode: z
        .enum(['add', 'replace', 'remove'])
        .optional()
        .describe(
          'set_labels: "add" (Standard) ergänzt, "replace" ersetzt alle, "remove" nimmt heraus'
        ),
      text: z
        .string()
        .min(1)
        .max(4000)
        .optional()
        .describe(
          'add_checklist_item: Text des Punkts (höchstens 500 Zeichen); set_checklist_item: neuer Text; comment_card: Text des Kommentars'
        ),
      checklist: z
        .string()
        .min(1)
        .max(80)
        .optional()
        .describe('add_checklist_item: Titel der Checkliste (fehlt sie, wird sie angelegt)'),
      itemId: z.string().optional().describe('set_checklist_item: Id des Punkts aus get_card'),
      done: z
        .boolean()
        .optional()
        .describe('set_checklist_item: abhaken (true) oder öffnen (false)'),
      documentId: z
        .string()
        .optional()
        .describe('link_document/unlink_document: Id eines Dokuments aus documents list'),
      name: z
        .string()
        .min(1)
        .max(80)
        .optional()
        .describe('add_field: Name des Felds; add_view: Name der Ansicht (sonst der Standardname)'),
      fieldType: fieldTypeSchema
        .exclude(['checklist'])
        .optional()
        .describe('add_field: Art des Felds'),
      options: z
        .array(z.string().min(1).max(80))
        .max(50)
        .optional()
        .describe('add_field: Auswahlwerte für singleSelect/multiSelect'),
      layout: viewLayoutSchema.optional().describe('add_view: Art der Ansicht'),
      notes: z
        .array(z.string().trim().min(1).max(2000))
        .min(1)
        .max(WHITEBOARD_NOTES_MAX)
        .optional()
        .describe('add_note: Texte der Haftnotizen, eine Notiz je Eintrag'),
      noteColor: z
        .enum(WHITEBOARD_NOTE_COLORS)
        .optional()
        .describe('add_note: Farbe aller Notizen (Standard yellow)'),
      groupName: z.string().optional().describe('share_board: Name des Projekts'),
      permission: z
        .enum(['viewer', 'editor'])
        .optional()
        .describe('share_board: "viewer" (nur lesen, Standard) oder "editor" (bearbeiten)'),
      mentions: z
        .array(z.string().min(1).max(120))
        .max(10)
        .optional()
        .describe(
          'comment_card: Personen (Name oder Profil-Id), die erwähnt und benachrichtigt werden'
        ),
      parentId: z
        .string()
        .optional()
        .describe('comment_card: Antwort auf diesen Kommentar (Id aus list_comments)'),
      scope: z
        .enum(['project', 'all'])
        .optional()
        .describe(
          'list_boards/my_tasks: "project" = nur die Boards des Projekts dieses Chats (Standard im Projekt-Chat), "all" = alle Boards der Person'
        ),
      mine: z
        .boolean()
        .default(true)
        .describe('my_tasks: nur Karten, die der Person zugewiesen sind (Standard)'),
      includeDone: z
        .boolean()
        .default(false)
        .describe('my_tasks: auch Karten in der Erledigt-Spalte'),
      limit: z.number().int().min(1).max(30).default(15),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const { action, boardId, cardId } = args;
      if (boardId && !isUuid(boardId)) {
        // Live 10.12.2026: das Modell gab den Board-Titel als Id und lief in einen DB-Fehler.
        return { error: `„${boardId}" ist keine boardId. Hol die Id zuerst mit list_boards.` };
      }
      if (
        OPT_IN_BOARD_WRITES.has(action) &&
        !threadId &&
        state.confirmMode !== 'mcp' &&
        state.headlessAllowWrites !== true
      ) {
        return {
          error:
            'Im Hintergrundlauf ändert der Grünerator Boards nur, wenn die Aufgabe „Schreibzugriffe im Lauf erlauben" eingeschaltet hat.',
        };
      }
      // Im Projekt-Chat meint „meine Boards" die des Projekts; `scope: 'all'` öffnet alle.
      const scopeGroupId = args.scope === 'all' ? null : (state.project?.id ?? null);
      const scopeNote = scopeGroupId
        ? 'Nur Boards dieses Projekts; scope="all" zeigt alle Boards der Person.'
        : null;

      if (action === 'list_boards') {
        const boards = await listUserBoards(userId, args.limit, scopeGroupId);
        const results = boards.map((b) => ({
          ...makeRow(
            b.title,
            `/boards/${b.id}`,
            officeKindLabel('boards', b.content),
            officeSnippet('boards', b.content)
          ),
          id: b.id,
          kind: 'board' as const,
          ...changedAt(b.updated_at),
        }));
        groundRows(sourceRegistry, results);
        return { resultCount: results.length, results, ...(scopeNote ? { note: scopeNote } : {}) };
      }

      if (action === 'get_cards') {
        if (!boardId) return { error: 'get_cards braucht boardId.' };
        const board = await loadBoardState(boardId, userId, { live: true });
        if (!board) return { error: 'Board nicht gefunden oder kein Zugriff.' };
        if (board.boardType === 'whiteboard') {
          // Ein Whiteboard hat keine Karten, sondern Notizen, Texte und Bereiche.
          // Ohne diesen Zweig kam „0 Karten" zurück, als wäre es leer.
          const texts = board.whiteboardTexts ?? [];
          ground(sourceRegistry, [
            {
              title: board.title,
              content: `Whiteboard „${board.title}": ${texts.join(' · ') || '(keine Texte)'}`,
              url: `/boards/${board.id}`,
            },
          ]);
          return {
            board: { id: board.id, title: board.title, boardType: 'whiteboard' as const },
            texts,
            hinweis:
              'Das ist ein Whiteboard: es hat keine Karten. Gezeigt sind die Texte der Notizen, Textelemente, Bereiche und Verbinder; Formen, Stiftstriche und Positionen sind nicht lesbar.',
          };
        }
        const shownRows = args.includeArchived ? board.rows : activeRows(board);
        const cards = collectCards(board, shownRows);
        ground(
          sourceRegistry,
          cards.map((c) => ({
            title: c.title,
            content: `Karte „${c.title}" (Status: ${c.status ?? '—'}${c.dueDate ? `, fällig ${c.dueDate}` : ''}${c.assignees.length ? `, zuständig: ${c.assignees.join(', ')}` : ''}) auf Board „${board.title}"`,
            url: `/boards/${board.id}`,
          }))
        );
        const doneId = getBoardDoneStatusId(board.fields);
        const columns = boardStatusOptions(board.fields).map((o) => ({
          id: o.id,
          name: o.name,
          isDone: o.id === doneId,
          cardCount: board.rows.filter((r) => r.cells[BOARD_STATUS_FIELD_ID] === o.id).length,
        }));
        // `cardCount` ist die GESAMTzahl; `collectCards` zeigt höchstens 50.
        return {
          board: { id: board.id, title: board.title },
          columns,
          cardCount: shownRows.length,
          shownCount: cards.length,
          cards,
          ...(shownRows.length > cards.length
            ? {
                hinweis: `Nur die ersten ${cards.length} von ${shownRows.length} Karten gezeigt; die übrigen sind hier nicht ansprechbar.`,
              }
            : {}),
        };
      }

      if (action === 'get_card') {
        if (!boardId || !cardId) return { error: 'get_card braucht boardId und cardId.' };
        const board = await loadBoardState(boardId, userId, { live: true });
        if (!board) return { error: 'Board nicht gefunden oder kein Zugriff.' };
        const row = board.rows.find((r) => r.id === cardId);
        if (!row) {
          return {
            error: `Die Karte „${cardId}" gibt es auf diesem Board nicht. Hol die Id mit get_cards.`,
          };
        }
        const snap = resolveCardDisplay(board.fields, row);
        const description = row.cells[BOARD_FIELD_IDS.DESCRIPTION];
        const card = {
          id: row.id,
          title: snap.cardTitle ?? '(ohne Titel)',
          description: typeof description === 'string' ? description : '',
          status: snap.statusLabel ?? null,
          dueDate: snap.dueDate ?? null,
          assignees: snap.assigneeNames,
          labels: snap.labelNames ?? [],
          checklists: parseBoardChecklists(row.cells[BOARD_FIELD_IDS.CHECKLIST]).map((g) => ({
            id: g.id,
            title: g.title,
            items: g.items.map((i) => ({ id: i.id, text: i.text, done: i.done })),
          })),
          linkedDocs: parseBoardLinkedDocs(row.cells[BOARD_FIELD_IDS.LINKED_DOCS]),
          ...(row.archivedAt ? { archived: true } : {}),
        };
        ground(sourceRegistry, [
          {
            title: card.title,
            content: `Karte „${card.title}" auf Board „${board.title}": ${card.description || '(ohne Beschreibung)'}`,
            url: `/boards/${board.id}`,
          },
        ]);
        return { board: { id: board.id, title: board.title }, card };
      }

      if (action === 'list_comments') {
        if (!boardId || !cardId) return { error: 'list_comments braucht boardId und cardId.' };
        const access = await checkBoardAccess(boardId, userId);
        if (!access.hasAccess) return { error: 'Board nicht gefunden oder kein Zugriff.' };
        const comments = await listBoardComments(boardId, cardId);
        ground(
          sourceRegistry,
          comments.map((c) => ({
            title: `Kommentar von ${c.author}`,
            content: `${c.author}: ${c.text}`,
            url: `/boards/${boardId}?card=${cardId}&comment=${c.id}`,
          }))
        );
        return { commentCount: comments.length, comments };
      }

      if (action === 'my_tasks') {
        // Standard wie das Tagesbriefing (`openCardsAssignedTo`): der Person
        // zugewiesen (Profil-Id) und nicht erledigt. `mine: false` liest breiter
        // — alles mit Datum oder Zuständigen —, für Team-Fragen im Projekt.
        // Capped at MAX_BOARDS (logged in the note).
        const MAX_BOARDS = 12;
        const mine = args.mine !== false;
        const includeDone = args.includeDone === true;
        const boards = await listUserBoards(userId, MAX_BOARDS, scopeGroupId);
        const tasks: Array<Record<string, unknown>> = [];
        for (const b of boards) {
          const board = await loadBoardState(b.id, userId);
          if (!board || board.boardType === 'whiteboard') continue;
          const doneId = getBoardDoneStatusId(board.fields);
          const rows = activeRows(board);
          const cards = collectCards(board, rows);
          cards.forEach((c, i) => {
            const cells = rows[i]?.cells ?? {};
            const done = doneId !== null && cells[FIELD_IDS.STATUS] === doneId;
            if (done && !includeDone) return;
            const relevant = mine
              ? boardAssigneeUserIds(cells[FIELD_IDS.ASSIGNEE]).includes(userId)
              : Boolean(c.dueDate || c.assignees.length);
            if (relevant) tasks.push({ ...c, done, board: board.title, boardId: b.id });
          });
        }
        ground(
          sourceRegistry,
          tasks.map((t) => ({
            title: String(t.title),
            content: `Aufgabe „${String(t.title)}" (Status: ${t.status ?? '—'}${t.dueDate ? `, fällig ${String(t.dueDate)}` : ''}${Array.isArray(t.assignees) && t.assignees.length ? `, zuständig: ${(t.assignees as string[]).join(', ')}` : ''}) auf Board „${String(t.board)}"`,
            url: `/boards/${String(t.boardId)}`,
          }))
        );
        if (tasks.length === 0) {
          groundNote(
            sourceRegistry,
            'Aufgaben',
            mine
              ? 'Keine offenen Aufgaben gefunden, die der Person zugewiesen sind.'
              : 'Keine anstehenden Aufgaben mit Fälligkeit oder Zuweisung auf den Boards gefunden.'
          );
        }
        const notes = [
          boards.length >= MAX_BOARDS
            ? `Nur die ${MAX_BOARDS} zuletzt bearbeiteten Boards durchsucht.`
            : null,
          scopeNote,
          mine && tasks.length === 0
            ? 'mine=false zeigt alle Karten mit Datum oder Zuständigen, auch anderer Personen.'
            : null,
        ].filter(Boolean);
        return {
          taskCount: tasks.length,
          tasks,
          ...(notes.length ? { note: notes.join(' ') } : {}),
        };
      }

      if (action === 'add_card') {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        const drafts: CardDraft[] = args.cards?.length
          ? args.cards
          : args.title?.trim()
            ? [
                {
                  title: args.title,
                  description: args.description,
                  status: args.status,
                  assignee: args.assignee,
                  dueDate: args.dueDate,
                },
              ]
            : [];
        if (!boardId || drafts.length === 0)
          return { error: 'add_card braucht boardId und title (oder cards).' };
        const board = await loadBoardState(boardId, userId);
        if (!board) return { error: 'Board nicht gefunden oder kein Zugriff.' };

        const rows: NewBoardCard[] = [];
        const hinweise: string[] = [];
        for (const draft of drafts) {
          const prepared = await prepareCardRow(
            board,
            draft,
            state.project?.id ?? null,
            requireUserId(state)
          );
          if ('error' in prepared) return prepared.error;
          rows.push(prepared.row);
          if (prepared.hinweis) hinweise.push(prepared.hinweis);
        }

        const titles = rows.map((r) => r.title);
        const single = rows.length === 1;
        const pending: PendingAction = {
          actionId: newActionId(),
          threadId: threadId ?? '',
          userId,
          title: single ? 'Karte hinzufügen' : `${rows.length} Karten hinzufügen`,
          preview: single
            ? `„${titles[0]}" → ${board.title}`
            : `${rows.length} Karten → ${board.title}`,
          createdAt: Date.now(),
          type: 'modify_board',
          payload: { boardId, rows, responseText: '' },
        };
        // Hintergrundlauf mit Opt-in (allow_writes): direkt schreiben statt
        // eine Karte zu speichern, die niemand bestätigen kann.
        if (!threadId) {
          const direct = await maybeRunHeadlessDirectWrite(state, threadId, pending);
          if (direct) {
            // Erfolgs-Notiz nur bei ok — bei { error } (z. B. Refusal aus dem
            // Executor) darf der Lauf nicht erfolgreich aussehen.
            const note =
              'ok' in direct
                ? single
                  ? `„${titles[0]}" wurde zu „${board.title}" hinzugefügt.`
                  : direct.note
                : '';
            groundNote(sourceRegistry, 'Karte hinzufügen', note);
            return direct;
          }
          return { error: 'Hinzufügen ist in diesem Kontext nicht möglich.' };
        }
        await emitToolConfirmAction(sse, pending, [
          { key: 'Board', value: board.title },
          single
            ? { key: 'Aufgabe', value: titles[0] }
            : { key: `${rows.length} Aufgaben`, value: titles.join(' · ') },
          ...cardPreviewFacts(rows),
        ]);
        const note = single
          ? `Bestätigung zum Hinzufügen von „${titles[0]}" zu „${board.title}" angefordert.`
          : `Bestätigung zum Hinzufügen von ${rows.length} Karten zu „${board.title}" angefordert (eine Karte zum Bestätigen).`;
        groundNote(sourceRegistry, 'Karte hinzufügen', note);
        return awaitingConfirmation(note, hinweise.length ? { hinweise } : {});
      }

      if (
        action === 'add_column' ||
        action === 'update_column' ||
        action === 'move_column' ||
        action === 'set_done_column' ||
        action === 'delete_column'
      ) {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        if (!boardId) return { error: `${action} braucht boardId.` };
        const column = args.column?.trim() ?? '';
        let ops: BoardOp[];
        if (action === 'add_column') {
          const names = (args.columns ?? []).map((n) => n.trim()).filter(Boolean);
          if (names.length === 0) return { error: 'add_column braucht columns (Spaltennamen).' };
          ops = names.map((name) => ({ op: 'add_column' as const, name }));
        } else if (action === 'set_done_column') {
          // Ohne column nichts tun: ein vergessenes Argument machte jede erledigte Karte wieder
          // offen (#6680). Keine Erledigt-Spalte heißt ausdrücklich „keine".
          if (!column) {
            return {
              error:
                'set_done_column braucht column (Name oder Id der Spalte, oder „keine" für keine Erledigt-Spalte).',
            };
          }
          ops = [
            { op: 'set_done_column', column: column.toLowerCase() === 'keine' ? null : column },
          ];
        } else if (!column) {
          return { error: `${action} braucht column (Name oder Id der Spalte).` };
        } else if (action === 'update_column') {
          if (!args.newName && !args.color) {
            return { error: 'update_column braucht newName oder color.' };
          }
          ops = [
            {
              op: 'update_column',
              column,
              ...(args.newName ? { name: args.newName } : {}),
              ...(args.color ? { color: args.color } : {}),
            },
          ];
        } else if (action === 'move_column') {
          if (args.position === undefined) return { error: 'move_column braucht position.' };
          ops = [{ op: 'move_column', column, position: args.position }];
        } else {
          const moveCardsTo = args.moveCardsTo?.trim();
          ops = [{ op: 'delete_column', column, ...(moveCardsTo ? { moveCardsTo } : {}) }];
        }
        if (!(await hasWriteAccess(boardId, userId))) {
          return { error: 'Keine Berechtigung, dieses Board zu bearbeiten.' };
        }
        if (action === 'delete_column') {
          // Immer zweistufig, auch für eine leere Spalte: der gespeicherte Stand hinkt dem offenen
          // Board nach, und ein MCP-Client, der erst die Rückfrage holt, darf nichts löschen.
          const board = await loadBoardState(boardId, userId, { live: true });
          if (!board) return { error: 'Board nicht gefunden oder kein Zugriff.' };
          const columnId = resolveBoardStatusId(board.fields, column);
          if (!columnId) return { error: `Die Spalte „${column}" gibt es nicht.` };
          const name = boardStatusOptions(board.fields).find((o) => o.id === columnId)?.name;
          const count = board.rows.filter(
            (r) => r.cells[BOARD_STATUS_FIELD_ID] === columnId
          ).length;
          const targetId = args.moveCardsTo
            ? resolveBoardStatusId(board.fields, args.moveCardsTo)
            : null;
          const target = boardStatusOptions(board.fields).find((o) => o.id === targetId)?.name;
          if (count > 0 && !target) {
            return {
              error: `In „${name}" liegen ${count} Karte(n). Frag, in welche Spalte sie wandern sollen, und gib sie als moveCardsTo mit.`,
            };
          }
          const question =
            count > 0
              ? `Soll die Spalte „${name}" gelöscht werden? Ihre ${count === 1 ? '1 Karte wandert' : `${count} Karten wandern`} nach „${target}".`
              : `Soll die leere Spalte „${name}" gelöscht werden?${target ? ` Karten, die inzwischen darin liegen, wandern nach „${target}".` : ''}`;
          const stop = confirmGate({
            state,
            threadId,
            confirm: args.confirm ?? false,
            question,
          });
          if (stop) {
            if ('note' in stop) groundNote(sourceRegistry, 'Bestätigung nötig', stop.note);
            return stop;
          }
        }
        try {
          const results = await applyBoardLiveOps(boardId, ops, userId);
          const note = results.map((r) => r.note).join(' ');
          groundNote(sourceRegistry, 'Spalten geändert', note);
          if (action === 'add_column') {
            const added = results.filter((r) => r.id).map((r) => ({ id: r.id, note: r.note }));
            return { ok: true, note, added };
          }
          return { ok: true, note };
        } catch (err) {
          return {
            error:
              err instanceof BoardCardError
                ? err.refusal
                : toUserFacingMessage(err, 'Die Spalten konnten nicht geändert werden.'),
          };
        }
      }

      if (action === 'rename_board') {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        const newTitle = args.title?.trim();
        if (!boardId || !newTitle) return { error: 'rename_board braucht boardId und title.' };
        const outcome = await renameBoard(boardId, userId, newTitle);
        if (outcome === 'not_found') return { error: 'Board nicht gefunden oder kein Zugriff.' };
        if (outcome === 'forbidden') {
          return { error: 'Keine Berechtigung, dieses Board umzubenennen.' };
        }
        const note = `Board in „${newTitle}" umbenannt.`;
        groundNote(sourceRegistry, 'Umbenannt', note);
        return { ok: true, note };
      }

      if (action === 'share_board' || action === 'delete_board') {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        if (!boardId) return { error: `${action} braucht boardId.` };
        const access = await checkBoardAccess(boardId, userId);
        if (!access.hasAccess) return { error: 'Board nicht gefunden oder kein Zugriff.' };
        const boardTitle = access.boardTitle ?? 'Board';
        // Erst hier ablehnen, nicht nach der Rückfrage: sonst fragt der Chat etwas, das nie geht.
        if (access.createdBy !== userId) {
          return {
            error:
              action === 'share_board'
                ? 'Nur die erstellende Person kann Boards teilen.'
                : 'Nur Eigentümer*innen können dieses Board löschen.',
          };
        }

        if (action === 'delete_board') {
          const stop = confirmGate({
            state,
            threadId,
            confirm: args.confirm ?? false,
            question: `Soll das Board „${boardTitle}" gelöscht werden? Es liegt danach 30 Tage im Papierkorb.`,
          });
          if (stop) {
            if ('note' in stop) groundNote(sourceRegistry, 'Bestätigung nötig', stop.note);
            return stop;
          }
          const db = getPostgresInstance();
          const runQuery: QueryRunner = <T>(sql: string, params?: unknown[]) =>
            db.query(sql, params) as Promise<T[]>;
          const result = await trashCollaborativeDocument(runQuery, boardId, userId, ['boards']);
          if (result.status === 'not_found') return { error: 'Board nicht gefunden.' };
          if (result.status !== 'ok') {
            return { error: 'Nur Eigentümer*innen können dieses Board löschen.' };
          }
          const note = `Board „${boardTitle}" liegt jetzt 30 Tage im Papierkorb.`;
          groundNote(sourceRegistry, 'Gelöscht', note);
          return { ok: true, note };
        }

        const groupName = args.groupName?.trim();
        if (!groupName) return { error: 'share_board braucht groupName.' };
        if (!threadId) return { error: 'Teilen ist in diesem Kontext nicht möglich.' };
        // Nur Projekte, denen die Person angehört (findGroups liefert auch öffentliche ohne Rolle).
        const group = (await findGroups(userId, groupName, 5)).find((g) => g.role);
        if (!group) return { error: `Kein Projekt „${groupName}" gefunden, der du angehörst.` };
        const permission = args.permission ?? 'viewer';
        const pending: PendingAction = {
          actionId: newActionId(),
          threadId,
          userId,
          title: 'Board teilen',
          preview: `„${boardTitle}" → ${group.name}`,
          createdAt: Date.now(),
          type: 'share_doc',
          payload: {
            docId: boardId,
            docTitle: boardTitle,
            groupId: group.id,
            groupName: group.name,
            permissionLevel: permission,
          },
        };
        await emitToolConfirmAction(sse, pending, [
          { key: 'Board', value: boardTitle },
          { key: 'Projekt', value: group.name },
          { key: 'Berechtigung', value: permission === 'editor' ? 'Bearbeiten' : 'Nur lesen' },
        ]);
        const note = `Bestätigung zum Teilen von „${boardTitle}" mit „${group.name}" angefordert.`;
        groundNote(sourceRegistry, 'Teilen', note);
        return awaitingConfirmation(note);
      }

      if (action === 'add_field' || action === 'add_view') {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        if (!boardId) return { error: `${action} braucht boardId.` };
        const name = args.name?.trim();
        let op: BoardOp;
        if (action === 'add_field') {
          if (!name || !args.fieldType) return { error: 'add_field braucht name und fieldType.' };
          const options = (args.options ?? []).map((o) => o.trim()).filter(Boolean);
          op = {
            op: 'add_field',
            name,
            fieldType: args.fieldType,
            ...(options.length ? { options } : {}),
          };
        } else {
          if (!args.layout) return { error: 'add_view braucht layout.' };
          op = { op: 'add_view', layout: args.layout, ...(name ? { name } : {}) };
        }
        if (!(await hasWriteAccess(boardId, userId))) {
          return { error: 'Keine Berechtigung, dieses Board zu bearbeiten.' };
        }
        try {
          const [result] = await applyBoardLiveOps(boardId, [op], userId);
          const note = result?.note ?? '';
          groundNote(sourceRegistry, 'Board geändert', note);
          return { ok: true, note, ...(result?.id ? { id: result.id } : {}) };
        } catch (err) {
          return {
            error:
              err instanceof BoardCardError
                ? err.refusal
                : toUserFacingMessage(err, 'Das Board konnte nicht geändert werden.'),
          };
        }
      }

      if (action === 'add_note') {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        if (!boardId) return { error: 'add_note braucht boardId.' };
        const texts = (args.notes ?? []).map((t) => t.trim()).filter(Boolean);
        if (texts.length === 0) return { error: 'add_note braucht notes (mindestens einen Text).' };
        if (!(await hasWriteAccess(boardId, userId))) {
          return { error: 'Keine Berechtigung, dieses Board zu bearbeiten.' };
        }
        try {
          const ids = await addWhiteboardNotes(
            boardId,
            texts.map((text) => ({ text, ...(args.noteColor ? { color: args.noteColor } : {}) }))
          );
          const note = ids.length === 1 ? '1 Notiz angelegt.' : `${ids.length} Notizen angelegt.`;
          groundNote(sourceRegistry, 'Whiteboard geändert', note);
          return { ok: true, note, ids };
        } catch (err) {
          return {
            error:
              err instanceof BoardCardError
                ? err.refusal
                : toUserFacingMessage(err, 'Die Notizen konnten nicht angelegt werden.'),
          };
        }
      }

      if (action === 'comment_card') {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        const text = args.text?.trim() ?? '';
        if (!boardId || !cardId || !text) {
          return { error: 'comment_card braucht boardId, cardId und text.' };
        }
        const access = await checkBoardAccess(boardId, userId);
        if (!access.hasAccess) return { error: 'Board nicht gefunden oder kein Zugriff.' };
        // Sonst hinge der Kommentar an einer Phantom-Id, die kein Board zeigt. Live gelesen:
        // eine eben angelegte Karte steht noch nicht im gespeicherten Stand (#6679).
        const board = await loadBoardState(boardId, userId, { live: true });
        const row = board?.rows.find((r) => r.id === cardId);
        if (!board || !row) {
          return {
            error: `Die Karte „${cardId}" gibt es auf diesem Board nicht. Hol die Id mit get_cards.`,
          };
        }
        const mentionBlocks: CommentBlock[] = [];
        for (const who of args.mentions ?? []) {
          const resolved = await resolveCardAssignee(
            boardId,
            who,
            state.project?.id ?? null,
            userId
          );
          if (!resolved.ok) return resolved.result;
          if (mentionBlocks.length) mentionBlocks.push({ type: 'text', text: ' ' });
          mentionBlocks.push({
            type: 'mention',
            userId: resolved.assignee.id,
            displayName: resolved.assignee.name,
          });
        }
        const title = resolveCardDisplay(board.fields, row).cardTitle ?? '(ohne Titel)';
        const names = mentionBlocks.flatMap((b) => (b.type === 'mention' ? [b.displayName] : []));
        const stop = confirmGate({
          state,
          threadId,
          confirm: args.confirm ?? false,
          question: `Soll ich auf „${title}" kommentieren: „${text}"?${names.length ? ` Benachrichtigt werden ${names.join(', ')}.` : ''}`,
        });
        if (stop) {
          if ('note' in stop) groundNote(sourceRegistry, 'Bestätigung nötig', stop.note);
          return stop;
        }
        const blocks: CommentBlock[] = mentionBlocks.length
          ? [...mentionBlocks, { type: 'text', text: ` ${text}` }]
          : [{ type: 'text', text }];
        try {
          const created = await createBoardComment({
            boardId,
            cardId,
            userId,
            blocks,
            parentId: args.parentId ?? null,
            boardTitle: access.boardTitle ?? board.title,
            requestLocale: state.userLocale ?? 'de-DE',
          });
          const note = `Kommentar auf „${title}" geschrieben.`;
          groundNote(sourceRegistry, 'Kommentiert', note);
          return { ok: true, note, commentId: created.comment.id };
        } catch (err) {
          return {
            error:
              err instanceof BoardCommentError
                ? err.userMessage
                : toUserFacingMessage(err, 'Der Kommentar konnte nicht geschrieben werden.'),
          };
        }
      }

      if (
        action === 'archive_card' ||
        action === 'restore_card' ||
        action === 'delete_card' ||
        action === 'set_labels' ||
        action === 'add_checklist_item' ||
        action === 'set_checklist_item' ||
        action === 'link_document' ||
        action === 'unlink_document'
      ) {
        const forbidden = refuseForbiddenAction(state, 'board');
        if (forbidden) return forbidden;
        if (!boardId || !cardId) return { error: `${action} braucht boardId und cardId.` };
        if (!(await hasWriteAccess(boardId, userId))) {
          return { error: 'Keine Berechtigung, dieses Board zu bearbeiten.' };
        }
        const built = await buildCardOp(action, cardId, args, userId);
        if ('error' in built) return built;
        if (action === 'delete_card') {
          const board = await loadBoardState(boardId, userId, { live: true });
          if (!board) return { error: 'Board nicht gefunden oder kein Zugriff.' };
          const row = board.rows.find((r) => r.id === cardId);
          if (!row) {
            return {
              error: `Die Karte „${cardId}" gibt es auf diesem Board nicht. Hol die Id mit get_cards.`,
            };
          }
          const title = resolveCardDisplay(board.fields, row).cardTitle ?? '(ohne Titel)';
          const stop = confirmGate({
            state,
            threadId,
            confirm: args.confirm ?? false,
            question: `Soll die Karte „${title}" endgültig gelöscht werden? Archivieren blendet sie nur aus und lässt sich zurücknehmen.`,
          });
          if (stop) {
            if ('note' in stop) groundNote(sourceRegistry, 'Bestätigung nötig', stop.note);
            return stop;
          }
        }
        try {
          const results = await applyBoardLiveOps(boardId, [built.op], userId);
          const note = results.map((r) => r.note).join(' ');
          groundNote(sourceRegistry, 'Karte geändert', note);
          const id = results[0]?.id;
          return {
            ok: true,
            note,
            ...(action === 'add_checklist_item' && id ? { itemId: id } : {}),
          };
        } catch (err) {
          return {
            error:
              err instanceof BoardCardError
                ? err.refusal
                : toUserFacingMessage(err, 'Die Karte konnte nicht geändert werden.'),
          };
        }
      }

      // Direct card edits (edit_card/move_card/set_due/assign) — need write access.
      // These write IMMEDIATELY (no confirm card), so the constraint check has to
      // come first.
      const forbiddenEdit = refuseForbiddenAction(state, 'board');
      if (forbiddenEdit) return forbiddenEdit;
      if (!boardId || !cardId) return { error: `${action} braucht boardId und cardId.` };
      if (!(await hasWriteAccess(boardId, userId))) {
        return { error: 'Keine Berechtigung, dieses Board zu bearbeiten.' };
      }
      let assigneeChange: BoardAssigneeChange | null = null;
      if (action === 'assign') {
        const who = args.assignee?.trim() ?? '';
        const mode = args.assigneeMode;
        if (!who) {
          if (mode !== 'replace') {
            return {
              error:
                'assign braucht assignee (Name oder Profil-Id); alle Zuständigen entfernt assigneeMode="replace" ohne assignee.',
            };
          }
          assigneeChange = { mode: 'replace', person: null };
        } else {
          const resolved = await resolveCardAssignee(
            boardId,
            who,
            state.project?.id ?? null,
            requireUserId(state)
          );
          if (resolved.ok) {
            assigneeChange = { mode, person: resolved.assignee };
          } else if (mode === 'remove' && resolved.kind === 'none') {
            // Ein Alt-Eintrag ohne Id (nackter Name) lässt sich nur über den Namen entfernen.
            assigneeChange = { mode, person: { id: '', name: who, avatarRobotId: 1 } };
          } else {
            return resolved.result;
          }
        }
      }
      try {
        const changes =
          action === 'edit_card'
            ? {
                ...(args.title !== undefined && { title: args.title }),
                ...(args.description !== undefined && { description: args.description }),
              }
            : action === 'move_card'
              ? { status: args.status ?? '' }
              : action === 'set_due'
                ? { dueDate: args.dueDate ?? null }
                : assigneeChange
                  ? { assignees: assigneeChange }
                  : {};
        const result = await updateBoardCard(boardId, cardId, changes);
        if (result.applied.length === 0) return { ok: true, note: 'Keine Änderung nötig.' };
        if (result.applied.includes('Zuständig')) {
          await recordAssignment({
            boardId,
            cardId,
            userId,
            names: result.assigneeNames,
            addedAssigneeIds: result.addedAssigneeIds,
            cardTitle: result.cardTitle,
          });
        }
        const note = `Karte aktualisiert (${result.applied.join(', ')}).`;
        groundNote(sourceRegistry, 'Karte bearbeitet', note);
        return { ok: true, note };
      } catch (err) {
        // Not through the media mapper: its "nicht gefunden" rule turned a wrong
        // card id into „Die Datei wurde nicht mehr gefunden" (live 11.10.2026).
        return {
          error:
            err instanceof BoardCardError
              ? err.refusal
              : toUserFacingMessage(err, 'Karte konnte nicht bearbeitet werden.'),
        };
      }
    },
  });
}

// ---------------------------------------------------------------------------
// media — reels + sharepics: list / get / delete
// ---------------------------------------------------------------------------

export function makeMediaTool(ctx: PersonalToolCtx): Tool {
  const { state, threadId, sourceRegistry } = ctx;
  return tool({
    description: `Zugriff auf die EIGENEN Medien der Person: Reels (untertitelte Videos), Sharepics (Social-Grafiken aus den Vorlagen) und KI-Bilder (aus dem Bild-Editor).
NUR LESEN: Dieses Tool erstellt und bearbeitet NICHTS. Soll ein Sharepic geändert werden und du hast kein Bearbeitungs-Tool, sag das — such nicht ersatzweise die Bibliothek ab.

NUTZE FÜR:
- auflisten (list, optional type="reel"|"sharepic"|"ki"). Sharepics und KI-Bilder sind zwei verschiedene Produkte — "meine Sharepics" meint type="sharepic", "meine KI-Bilder" type="ki".
- Reels nach INHALT suchen (search mit query) — durchsucht Titel UND das gesprochene Untertitel-Transkript, z. B. "das Reel über Windkraft"
- das volle Transkript eines Reels holen (transcript mit ref="reel:<id>") — nötig, bevor du eine Caption, einen Social-Post oder eine Zusammenfassung zum Video schreibst
- löschen (delete mit ref aus der Liste + confirm=true nach Zustimmung)

TYPISCHER ABLAUF für "such das Reel zu Thema X und schreib eine Caption": erst search, dann transcript für den besten Treffer, dann die Caption aus dem Transkript formulieren.

Über ALLE eigenen Inhalte hinweg (Dokumente, Tabellen, Präsentationen und Reels zusammen) sucht 'find_content'.`,
    inputSchema: z.object({
      action: z.enum(['list', 'search', 'transcript', 'delete']),
      type: z.enum(['all', 'reel', 'sharepic', 'ki']).default('all'),
      query: z.string().optional().describe('Suchbegriff (nur bei action="search")'),
      ref: z
        .string()
        .optional()
        .describe('Handle aus der Liste ("reel:<id>" oder "sharepic:<token>", auch für KI-Bilder)'),
      confirm: z.boolean().default(false),
      limit: z.number().int().min(1).max(30).default(15),
    }),
    execute: async ({ action, type, query, ref, confirm, limit }) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };

      if (action === 'search') {
        const q = (query ?? '').trim();
        if (!q) return { error: 'search braucht query.' };
        const hits = await searchReels(userId, q, Math.min(limit, 10));
        const results = hits.map((h) =>
          makeRow(
            h.title,
            h.url,
            'Reel',
            h.snippet || (h.matchedTranscript ? null : 'Titeltreffer'),
            `reel:${h.id}`
          )
        );
        groundRows(sourceRegistry, results);
        return {
          resultCount: results.length,
          results,
          ...(results.length > 0 && {
            note: 'Für eine Caption/Zusammenfassung zuerst action="transcript" mit dem ref des passenden Reels aufrufen.',
          }),
        };
      }

      if (action === 'transcript') {
        if (!ref) return { error: 'transcript braucht ref (z. B. "reel:<id>").' };
        const [kind, handle] = ref.split(':', 2);
        if (kind !== 'reel' || !handle) {
          return { error: 'transcript gibt es nur für Reels (ref="reel:<id>").' };
        }
        const found = await getReelTranscript(userId, handle);
        if (!found) {
          return { error: 'Reel nicht gefunden, kein Zugriff, oder es hat keine Untertitel.' };
        }
        ground(sourceRegistry, [
          {
            title: found.title,
            content: `Untertitel-Transkript des Reels „${found.title}" (gesprochener Videoinhalt):\n${found.transcript}`,
            url: reelUrl(handle),
          },
        ]);
        return {
          title: found.title,
          url: reelUrl(handle),
          segmentCount: found.segmentCount,
          transcript: found.transcript,
        };
      }

      if (action === 'list') {
        const results: ResultRow[] = [];
        if (type === 'all' || type === 'reel') {
          const svc = getSubtitlerProjectService();
          await svc.ensureInitialized();
          const reels = await svc.getUserProjects(userId);
          for (const r of reels.slice(0, limit)) {
            results.push(
              makeRow(
                r.title || 'Reel',
                `/studio/video?project=${r.id}`,
                'Reel',
                r.status,
                `reel:${r.id}`
              )
            );
          }
        }
        if (type === 'all' || type === 'sharepic' || type === 'ki') {
          // A filtered ask has to look past `limit`: someone's 15 most recent
          // images can be Sharepics throughout while the KI-Bilder they asked
          // for sit just below the cut. 100 is the service's own ceiling.
          const shares = await getSharedMediaService().getUserShares(
            userId,
            'image',
            USER_VISIBLE_SHARE_STATUSES,
            type === 'all' ? limit : 100
          );
          let taken = 0;
          for (const s of shares) {
            if (taken >= limit) break;
            // Sharepics and KI-Bilder are separate products with separate
            // sections in every gallery, so the same split has to reach the
            // model. `isKiImage` is the classification those galleries use:
            // `content_origin` first, falling back to the legacy `image_type`
            // for rows written before that column existed.
            const ki = isKiImage({ contentOrigin: s.content_origin, imageType: s.image_type });
            if (type === 'sharepic' && ki) continue;
            if (type === 'ki' && !ki) continue;
            const label = ki ? 'KI-Bild' : 'Sharepic';
            results.push(
              makeRow(
                s.title || label,
                `/share/${s.share_token}`,
                label,
                null,
                // One handle namespace for both: the share token is what the
                // delete path resolves, and a KI image is not a different row.
                `sharepic:${s.share_token}`
              )
            );
            taken++;
          }
        }
        groundRows(sourceRegistry, results);
        return { resultCount: results.length, results };
      }

      // delete
      if (!ref) return { error: 'delete braucht ref (aus der Liste).' };
      const stop = confirmGate({
        state,
        threadId,
        confirm,
        question: 'Soll dieses Medium wirklich gelöscht werden?',
      });
      if (stop) return stop;
      const [kind, handle] = ref.split(':', 2);
      if (kind === 'reel') {
        const result = await getSubtitlerProjectService().trashProject(userId, handle);
        if (result !== 'ok') return { error: 'Reel nicht gefunden oder kein Zugriff.' };
        groundNote(sourceRegistry, 'Gelöscht', 'Reel liegt jetzt im Papierkorb.');
        return { ok: true, note: 'Reel liegt jetzt im Papierkorb.' };
      }
      if (kind === 'sharepic') {
        const result = await getSharedMediaService().trashShare(userId, handle);
        if (result === 'studio_asset') return { error: STUDIO_ASSET_SHARE_DELETE_MESSAGE };
        if (result !== 'ok') return { error: 'Bild nicht gefunden oder kein Zugriff.' };
        groundNote(sourceRegistry, 'Gelöscht', 'Bild liegt jetzt im Papierkorb.');
        return { ok: true, note: 'Bild liegt jetzt im Papierkorb.' };
      }
      return { error: 'Unbekannter Medien-Verweis.' };
    },
  });
}
