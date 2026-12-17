/**
 * Zod schemas for chat-graph endpoints.
 *
 * Note: Both /stream and /resume endpoints use SSE (Server-Sent Events) for
 * their responses, so the response schemas here only model the HTTP-level
 * body returned on validation errors or early exits. The actual streaming
 * data is opaque from a ts-rest contract perspective.
 */
import { z } from 'zod';

import { currentBoardSchema } from './boards.js';
import { canvasAiCapabilitiesSchema, canvasAiSnapshotSchema } from './canvasAi.js';
import { computePayloadSchema } from './chatStreamEvents.js';
import { computerUseRequestSchema } from './computerUse.js';
import { roleRefSchema } from './roleRef.js';
import {
  SHAREPIC_UPLOAD_MAX,
  sharepicOwnPhotoSchema,
  sharepicSpecSchema,
} from './sharepicCreator.js';

// ── Shared sub-schemas ──────────────────────────────────────────────────────

/**
 * „Bereich markieren“: a rectangle the person drew on a sharepic slide for the
 * next turn. Normalised to the slide (origin top left), so it survives any
 * render size. `page` is the 0-based slide of a deck (0 for a single sharepic).
 */
const unit = z.number().min(0).max(1);
export const sharepicRegionSchema = z
  .object({
    page: z.number().int().min(0),
    x: unit,
    y: unit,
    w: unit,
    h: unit,
  })
  // The rectangle must lie on the slide (float tolerance).
  .refine((r) => r.x + r.w <= 1 + 1e-6 && r.y + r.h <= 1 + 1e-6, {
    message: 'region must lie within the slide',
  });
export type SharepicRegion = z.infer<typeof sharepicRegionSchema>;

/**
 * Reference to a single file inside a user's connected Wolke (Nextcloud)
 * share link. Selected via the @wolke mentionable in chat; resolved
 * server-side at send-time by downloading the file via WebDAV.
 */
export const wolkeFileRefSchema = z.object({
  shareLinkId: z.string(),
  path: z.string(),
  name: z.string(),
});
export type WolkeFileRef = z.infer<typeof wolkeFileRefSchema>;

/**
 * Reference to a single file inside a user's Nango-connected provider account
 * (Microsoft / Google / Jira / Confluence). Selected via the @connect
 * mentionable in chat; resolved server-side at send-time by downloading the
 * file content via the matching provider API client. Like wolkeFileRefSchema,
 * the server keeps the ref per thread (`chat_threads.cloud_file_refs`) and
 * re-reads the file every turn; its contents are not stored.
 */
export const connectFileRefSchema = z.object({
  provider: z.string(),
  fileId: z.string(),
  name: z.string(),
  mimeType: z.string().nullish(),
});
export type ConnectFileRef = z.infer<typeof connectFileRefSchema>;

/**
 * A notebook source handed from the document reader to the chat ("Mit KI
 * zusammenfassen" / "Im Chat besprechen"). Exactly the two shapes the reader
 * loads by: a user document — own, or read through a shared notebook, which is
 * why `notebookId` travels — or a system-collection document named by its
 * STORED `source_url` (a `wolke://` key, not the display URL). The server
 * re-authorizes every ref each turn with the reader's own access rules and
 * keeps it per thread (`chat_threads.notebook_source_refs`).
 */
export const notebookSourceRefSchema = z.union([
  z.object({ documentId: z.string().guid(), notebookId: z.string().max(128).nullable() }),
  z.object({ collectionId: z.string().min(1).max(128), sourceUrl: z.string().min(1).max(2048) }),
]);
export type NotebookSourceRef = z.infer<typeof notebookSourceRefSchema>;
export const NOTEBOOK_SOURCE_REFS_MAX = 5;

/**
 * A single chat message on the wire. Two client formats reach the stream
 * endpoint: the chat UI sends AI-SDK UIMessages (`parts` array), the voice
 * surfaces send plain `{ role, content }` ModelMessages. The server gives
 * content-only messages a text `parts` array (`contentToUIParts`) before
 * `convertToModelMessages`, so the schema only pins down the
 * envelope (role + at least one payload field) and lets the part/content
 * internals through untouched (`passthrough`, so Zod doesn't strip the
 * AI-SDK part fields it doesn't know about).
 */
export const chatWireMessageSchema = z
  .object({
    id: z.string().nullish(),
    role: z.enum(['system', 'user', 'assistant']),
    parts: z.array(z.object({ type: z.string() }).passthrough()).nullish(),
    content: z.union([z.string(), z.array(z.unknown())]).nullish(),
  })
  .passthrough()
  .refine((m) => m.parts != null || m.content != null, {
    message: 'message must have either parts or content',
  });
export type ChatWireMessage = z.infer<typeof chatWireMessageSchema>;

/**
 * File attachment payload from the frontend (base64 data + metadata).
 * Mirrors `ProcessedAttachment` in the ChatGraph types.
 */
export const chatAttachmentSchema = z.object({
  name: z.string(),
  type: z.string(),
  size: z.number(),
  data: z.string(),
  isImage: z.boolean(),
});
export type ChatAttachment = z.infer<typeof chatAttachmentSchema>;

// ── Request bodies ──────────────────────────────────────────────────────────
//
// All optional fields use `.nullish()` (= `.optional().nullable()`) so they
// accept both `undefined` and `null`. The frontend follows the project's
// `feedback_no_undefined` convention and sends `null` for unset values, so
// plain `.optional()` (which only accepts `undefined`) would 400 every
// request. Handler code uses `?? undefined` at call sites that need
// `T | undefined` (it's only ~3 fields, so a transform helper is overkill).

/**
 * Client shell that sent the request. Absent/null means 'web' (covers old
 * clients and the Tauri desktop app, which ships the web frontend). The
 * backend redirects web-only features (sharepic) on 'app'.
 */
export const clientPlatformSchema = z.enum(['web', 'app']);
export type ClientPlatform = z.infer<typeof clientPlatformSchema>;

/**
 * Live canvas state injected by the sharepic studio's chat sidebar. Primary
 * context for sharepic Q&A and the target of the loop's `edit_document` tool on
 * the canvas surface: `snapshot`/`capabilities` are what the op planner
 * (runCanvasSuggest) reads, `text` is the structured sharepic text the model
 * reads under the "AKTUELLES DOKUMENT" heading — it replaced the
 * `currentDocument` imitation this sidebar used to send.
 */
/**
 * A creator sharepic's semantic spec, sent next to the snapshot when every page
 * of the open deck has a valid `sharepicSource`. Its presence mounts the loop's
 * `edit_current_sharepic` (spec path) instead of the op planner. `focusSlide`
 * is 0-based into `deckSpec.slides`, `selection` the selected composer element
 * ids on that slide.
 */
export const SHAREPIC_SELECTION_MAX = 50;

export const currentCanvasSharepicSchema = z
  .object({
    deckSpec: sharepicSpecSchema,
    focusSlide: z.number().int().min(0),
    selection: z.array(z.string()).max(SHAREPIC_SELECTION_MAX),
    // Unused in v1: the web never fills it; own photos already on the deck stay
    // valid through `deckSpec` alone (draftSharepic keeps them). Kept, F0.
    photos: z.array(sharepicOwnPhotoSchema).max(SHAREPIC_UPLOAD_MAX).optional(),
  })
  .refine((s) => s.focusSlide < s.deckSpec.slides.length, 'focusSlide außerhalb des Decks');
export type CurrentCanvasSharepic = z.infer<typeof currentCanvasSharepicSchema>;

export const currentCanvasSchema = z.object({
  id: z.string(),
  template: z.string(),
  snapshot: canvasAiSnapshotSchema,
  capabilities: canvasAiCapabilitiesSchema,
  text: z.string(),
  /** Ids from `snapshot.elementsSummary` the user has selected on the canvas. */
  selectedElementIds: z.array(z.string()).nullish(),
  // Read tolerantly: a spec that no longer validates (hand edits past a limit)
  // falls back to the op path instead of failing the whole chat request.
  sharepic: currentCanvasSharepicSchema.nullish().catch(null),
});
export type CurrentCanvas = z.infer<typeof currentCanvasSchema>;

/** KI-Seitenleiste im Sites-Editor: the open Website and what is selected in it, by id. */
export const currentSiteSchema = z.object({
  id: z.string().guid(),
  pageId: z.string().max(80).nullish(),
  blockId: z.string().max(80).nullish(),
  itemId: z.string().max(80).nullish(),
  /** The blog article open in the article editor of that Website. */
  postId: z.string().guid().nullish(),
});
export type CurrentSite = z.infer<typeof currentSiteSchema>;

/**
 * The per-surface "AI may edit the OPEN artefact" keys the editor sidebars put
 * into `customEnabledTools`. One key per surface, so a custom agent inside a
 * sidebar still resolves to the right surface (#3438) and a search-route agent
 * can be stripped of all of them at once (#3435). Wire values: additive only,
 * never renamed. `edit_current_doc` is also a classifier intent id; the key
 * and the intent are different things that happen to share a spelling.
 *
 * THE ORDER IS LOAD-BEARING, and it is why `edit_current_doc` sits LAST rather
 * than first: `resolveEditorSurfaceKind` walks this array and takes the first
 * enabled key, and during the compatibility window the sheets and presentations
 * sidebars send their own key AND `edit_current_doc` (so a backend without
 * #3438 still mounts the edit tool). Doc-first would hand exactly those turns
 * back to the doc surface — the bug this registry exists to fix. Specific
 * before general; a surface that ever shares a key must go above `doc` too.
 */
export const editorEditToolKeySchema = z.enum([
  'edit_current_sheet',
  'edit_current_presentation',
  'edit_current_board',
  'edit_current_canvas',
  'edit_current_pdf',
  'edit_current_doc',
]);
export type EditorEditToolKey = z.infer<typeof editorEditToolKeySchema>;
export const EDITOR_EDIT_TOOL_KEYS = editorEditToolKeySchema.options;

export const chatStreamBodySchema = z.object({
  messages: z.array(chatWireMessageSchema).min(1),
  agentId: z.string().nullish(),
  threadId: z.string().nullish(),
  enabledTools: z.record(z.string(), z.boolean()).nullish(),
  modelId: z.string().nullish(),
  // Additiv (Plan 2026-12-15-de-modellkosten.md): bestätigt, dass die
  // Modellwahl AUSDRÜCKLICH vom Nutzer für diese Nachricht getroffen wurde.
  // 'user' = aktiv im Wähler picked; 'auto' = automatisch aufgelöst
  // (resolveAutoModel, gespeicherte Voreinstellung, Notebook-Tiefe). Alte
  // Clients senden das Feld nicht — ihr automatisch mitgesendetes Ultra gilt
  // serverseitig für DE-Konten dann nicht als ausdrückliche Wahl.
  modelSelectionSource: z.enum(['user', 'auto']).nullish(),
  attachments: z.array(chatAttachmentSchema).nullish(),
  notebookIds: z.array(z.string()).nullish(),
  forcedTools: z.array(z.string()).nullish(),
  documentIds: z.array(z.string()).nullish(),
  textIds: z.array(z.string()).nullish(),
  documentChatIds: z.array(z.string()).nullish(),
  documentChatMode: z.boolean().nullish(),
  attachmentContext: z.string().nullish(),
  // A spreadsheet result the client computed in the browser (Pyodide/pandas) —
  // forwarded so the backend can hand it to the model as ground truth.
  computedResult: computePayloadSchema.nullish(),
  // Tool names this client can execute locally (e.g. 'run_python' when the web
  // host injected a Pyodide runner). The backend only emits a client_tool
  // interrupt for tools listed here; clients without the capability (mobile,
  // voice) keep the legacy prompt-guidance path. Also carries capabilities:
  // 'tabelle_auswerten' = this client resumes a client tool after an approval
  // (older bundles send only 'run_python' and would stall).
  clientTools: z.array(z.string()).nullish(),
  // Additiv (12/2026): Computer-Use-Auftrag der Desktop-App — versionierter Lauf
  // (`runId`, erzeugt von Tauri) mit den freigegebenen lokalen Zielen. Nur gesetzt,
  // wenn der Client zugleich `browser_action`/`desktop_action` in `clientTools`
  // meldet; Web/Mobile/Voice senden nichts und der Server ignoriert das Feld.
  computerUse: computerUseRequestSchema.nullish(),
  platform: clientPlatformSchema.nullish(),
  // Visual-block fence kinds this client draws as components (```bars, …, see
  // `VISUAL_BLOCK_KINDS`). The backend only teaches the model the kinds listed
  // here: a client that does not send the field — every shipped app binary
  // before it — would show the JSON as a code block. Free strings rather than
  // the enum, so a newer client listing a kind this backend does not know yet
  // is not rejected.
  visualBlocks: z.array(z.string()).nullish(),
  // Confirm-card types this client renders (`confirmActionTypeSchema`). A
  // shipped client drops a card whose type its enum lacks, silently; the server
  // only emits the types listed here and tells the model otherwise. Absent =
  // `CONFIRM_ACTION_TYPES_APP_1_7_0`. Free strings, like `visualBlocks`.
  confirmActions: z.array(z.string()).nullish(),
  // True = this client renders EVERY `confirm_action` of an answer (one card
  // per actionId). Absent = a shipped client that keeps only the last card of
  // an answer and drops the earlier ones unseen, so the server allows one card
  // per answer and tells the model about the rest.
  confirmActionList: z.boolean().nullish(),
  // Sharepic sizes this client can show (`sharepicSizeSchema`: '4:5', '3:4', '1:1',
  // '9:16'). A shipped app binary validates a creator spec with the format enum it
  // was built with and drops one in a size it lacks, so the server only drafts or
  // sets the sizes listed here. Absent = `SHAREPIC_SIZES_BEFORE_SQUARE_AND_STORY`
  // (see `resolveSharepicSizes`). Free strings, like `visualBlocks`.
  sharepicSizes: z.array(z.string()).nullish(),
  defaultNotebookId: z.string().nullish(),
  boardIds: z.array(z.string()).nullish(),
  sheetIds: z.array(z.string()).nullish(),
  docMentionIds: z.array(z.string()).nullish(),
  wolkeFiles: z.array(wolkeFileRefSchema).nullish(),
  connectFiles: z.array(connectFileRefSchema).nullish(),
  notebookSourceRefs: z.array(notebookSourceRefSchema).max(NOTEBOOK_SOURCE_REFS_MAX).nullish(),
  currentDocument: z
    .object({
      id: z.string(),
      title: z.string().nullish(),
      markdown: z.string(),
      selectionText: z.string().nullish(),
    })
    .nullish(),
  // Live board state injected by the boards assistant surface (FAB on the boards
  // page). Primary context for board Q&A and the edit_current_board intent.
  currentBoard: currentBoardSchema.nullish(),
  currentCanvas: currentCanvasSchema.nullish(),
  // KI-Seitenleiste im Sites-Editor: the open Website and what is selected in
  // it, by id. The server binds the site tools to it after an editor-role
  // check; without the role the field is ignored. Additive (12/2026).
  currentSite: currentSiteSchema.nullish(),
  // The site creator (/sites/erstellen): the chat leads through a new Website and builds it
  // with site_anlegen. Ignored without the Sites entitlement or next to currentSite.
  // Additive (12/2026).
  siteCreate: z.boolean().nullish(),
  // The sharepic variant the user marked as "active for chat editing" (card
  // toggle). Targets the sharepic_edit branch; canvasId is set once the
  // variant has been minted into a canvas document.
  currentSharepic: z
    .object({
      variantId: z.string(),
      canvasId: z.string().nullish(),
      canvasType: z.string(),
      // „Bereich markieren“: the area the person drew on the slide for THIS
      // turn. Additive (12/2026); older servers ignore it.
      region: sharepicRegionSchema.nullish(),
    })
    .nullish(),
  // The combined social post the user marked as "active for chat editing"
  // (EXPERIMENTAL card toggle). Targets the social-post TEXT edit branch
  // explicitly, so edits hit the activated post instead of the newest one.
  currentSocialPost: z
    .object({
      postId: z.string(),
    })
    .nullish(),
  // Freier Systemprompt des „eigenen" Chats. Für Rollen aus dem Katalog steht
  // hier NICHTS mehr: deren Auftrag ist parteiintern, liegt server-seitig und
  // wird über `roleRef` aufgelöst. Das Feld bleibt für frei eingetippte Rollen
  // (KI-erzeugt, beim Anlegen gespeichert) und für Bestandsdaten.
  customSystemPrompt: z.string().nullish(),
  // Verweis auf eine gespeicherte Rolle der Person. Das Backend sucht sie in
  // den User-Defaults und setzt den Systemprompt aus dem internen Baustein
  // zusammen — Ebene UND Bezeichnung, weil dieselbe Bezeichnung auf mehreren
  // Ebenen vorkommt.
  roleRef: roleRefSchema.nullish(),
  roleName: z.string().nullish(),
  // Seed for a brand-new thread: the generated text (Antrag, PM, Social) the
  // user came to chat about. Backend persists it as the first assistant
  // message of the newly created thread so it survives reloads. Ignored when
  // threadId is set (i.e. not a new-thread request).
  initialAssistantMessage: z.string().max(50_000).nullish(),
  // Start a „Temporärer Chat" when the server creates the thread itself (no or
  // a reaped `threadId`). Ignored for an existing thread: its
  // `chat_threads.is_temporary` column is the truth. The web client creates
  // threads over REST and sends `temporary` there.
  temporary: z.boolean().nullish(),
  // Mention key of the currently-active skill (e.g. 'instagram', 'presse',
  // 'twitter'). When set, the backend looks up the skill in SKILLS and
  // appends its `skillSystemPrompt` to the agent's systemRole for this turn,
  // so platform-specific spec only loads when the relevant skill is active.
  activeSkillMention: z.string().nullish(),
  // Die im Composer gewählte Textform (Chip), wenn die Nachricht ZUSÄTZLICH
  // eine Rezept-Erwähnung trägt — `activeSkillMention` nennt dann die getippte.
  // Additiv (10/2026): erst damit sieht der Server beide Wahlen und kann ein
  // Methoden-Rezept (Bundestag-Recherche, Rechtsstand) neben die Textsorte
  // legen. Zwei Textsorten bleiben exklusiv, die getippte gewinnt wie bisher.
  ambientSkillMention: z.string().nullish(),
  // Row id of the active user recipe ("angelernte Textform"). Wins over
  // activeSkillMention when both are set — old clients only ever send the
  // mention, so they keep working unchanged.
  activeRecipeId: z.string().guid().nullish(),
  // Regenerate the last assistant turn: the backend skips re-persisting the
  // (unchanged) user message and deletes the trailing assistant message(s)
  // before streaming the replacement. Keeps chat_messages linear (no dupes).
  regenerate: z.boolean().nullish(),
  // Edit-resubmit: DB id of the persisted user message the edit starts from.
  // Backend deletes that message and everything created at/after it, then
  // proceeds normally (edited user message + fresh assistant reply).
  replaceFromMessageId: z.string().nullish(),
  // URLs explicitly attached via the @link composer mention. Merged into the
  // classifier's detected URLs and crawled through the existing scrape_url
  // pipeline (selectAndCrawlTopUrls).
  webpageUrls: z.array(z.string().url()).nullish(),
});

export const chatResumeBodySchema = z.object({
  threadId: z.string(),
  // Additiv (Plan 2026-12-15-de-modellkosten.md): Modellwahl des fortgesetzten
  // Zuges + Quelle. Nur 'user' zusammen mit modelId 'gruenerator-ultra' gibt
  // für DE Large 4 frei; fehlt eins von beiden, gilt die Wahl als nicht bestätigt.
  modelId: z.string().nullish(),
  modelSelectionSource: z.enum(['user', 'auto']).nullish(),
  // ask_human path (legacy, still used): the human's answer string.
  resume: z.string().optional(),
  // Generic client-tool path: the tool that was executed client-side and its
  // result (e.g. run_python → stdout). Kept separate from `resume` so the
  // ask_human flow is untouched.
  toolName: z.string().optional(),
  result: z.unknown().optional(),
  // Additiv (12/2026): Computer-Use-Resume — die Kennungen binden das Ergebnis
  // an genau eine lokale Freigabe und eine wartende Serverpause. Ältere Clients
  // senden sie nicht; der Server prüft sie nur, wenn `computerUse` im Stream-Body
  // des ursprünglichen Requests stand.
  runId: z.string().max(64).nullish(),
  clientToolTurnId: z.string().nullish(),
  // Werkzeug-Freigabe: die Entscheidungen zu den zurückgehaltenen Aufrufen.
  approvalTurnId: z.string().optional(),
  toolApprovals: z
    .array(
      z.object({
        toolCallId: z.string(),
        approved: z.boolean(),
        optionId: z.enum(['allow-once', 'allow-always', 'reject-once']).optional(),
        reason: z.string().max(500).optional(),
      })
    )
    .optional(),
});

export type ChatToolApprovalDecision = z.infer<
  typeof chatResumeBodySchema
>['toolApprovals'] extends (infer T)[] | undefined
  ? T
  : never;

// ── Response schemas ────────────────────────────────────────────────────────

// SSE success responses are declared as c.noBody() in chatGraphContract.ts —
// see that file for why. Only the error shape needs a schema.
export const chatGraphErrorResponseSchema = z.object({
  error: z.string(),
});

/** Path params of the resumable-stream routes: the placeholder assistant message id. */
export const chatStreamIdParamsSchema = z.object({ streamId: z.string().guid() });
