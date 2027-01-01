/**
 * Shared types for the agentic chat tool loop (Phase 0 plumbing).
 *
 * Kept dependency-light so unit tests and the wire/persistence layers can import
 * these without pulling in the AI SDK, providers, or the DB. The loop substrate
 * itself (agenticRespondService, Phase 1) builds on top of these.
 */
import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { McpResultImage } from '../../../../services/mcp/UserMCPClient.js';
import type { PersistedConfirmAction } from '@gruenerator/contracts';

/**
 * One executed tool step, persisted on the assistant message as `toolCalls` and
 * rehydrated by the frontend thread-reload conversion. Shape is what the
 * tool-ui renderers and `threadMessageConversion` already expect.
 */
export interface PersistedStep {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  /** Set ONLY on failure. The live card learns the outcome from the
   *  `tool_step_result` event's `ok` flag, which was never persisted — so a
   *  failed connector call came back GREEN after a thread reload. Absent means
   *  "succeeded", which keeps every pre-existing thread reading correctly. */
  ok?: false;
  /** MCP connector server title (e.g. "Notion"). Present only for MCP tool
   *  steps; lets a later turn identify + replay which server was used, since
   *  the `m<serverKey>__` tool name alone isn't human-readable. */
  serverName?: string;
  /** Character index into the FINAL answer text at the moment this tool call
   *  started — lets thread reload interleave text segments and tool cards in
   *  the live order. Monotonically non-decreasing across a turn's steps.
   *  Absent on legacy messages, split-mode turns (#5441), and after a
   *  citation clamp rewrote the text (offset drift protection). */
  textOffset?: number;
  /** The confirm cards of the answer this step ran in. Added by `toToolSteps`
   *  when a thread is read back, never persisted. */
  turnCards?: Pick<PersistedConfirmAction, 'actionId' | 'status'>[];
}

/** Herkunft eines Konnektor-Werkzeugs, soweit die Freigabe sie unterscheidet. */
export interface ToolOrigin {
  /** `mcp` = von der Nutzer*in verbunden, `managed` = von uns betrieben. */
  kind: 'mcp' | 'managed';
  /** `mcp_servers.id` bzw. der Systemschlüssel des betriebenen Servers. */
  serverId: string;
  /** Der Werkzeugname am Server — nicht der Katalogschlüssel `m<key>__<tool>`. */
  remoteToolName: string;
  /**
   * `annotations.readOnlyHint`, so wie der Server ihn geschickt hat — eine
   * BEHAUPTUNG, keine Tatsache. Wird hier ungefiltert durchgereicht; ob sie
   * zählt, entscheidet allein `approvalPolicy.ts` (und dort nur für
   * `kind: 'managed'`). Fehlt = der Server hat nichts gesagt, nicht `false`.
   */
  readOnlyHint?: boolean;
}

/** Anzeigename eines Konnektor-Werkzeugs plus seine Herkunft. */
export interface ToolLabel {
  serverName: string;
  toolName: string;
  origin?: ToolOrigin;
}

/**
 * Ein Werkzeugaufruf, der auf die Freigabe der Nutzer*in wartet. Trägt alles,
 * was die Karte zeigt und was die Fortsetzung braucht — beim Entscheiden ist
 * der Zug beendet, es steht also nichts mehr im Speicher.
 */
export interface PendingToolCall {
  toolCallId: string;
  /** Katalogschlüssel, bei MCP also der Namensraum-Name `m<key>__<tool>`. */
  toolName: string;
  args: Record<string, unknown>;
  /** Schlüssel der dauerhaften Freigabe — siehe `approvalPolicy.ts`. */
  scopeKey: string;
  title?: string;
  serverName?: string;
}

/**
 * Eine Rückfrage aus dem laufenden Loop (`ask_human`-Tool), die auf die Antwort
 * der Nutzer*in wartet. Wie `PendingToolCall` trägt sie alles, was Karte und
 * Fortsetzung brauchen — beim Antworten ist der Zug beendet.
 */
export interface PendingAskRequest {
  toolCallId: string;
  question: string;
  options?: string[];
}

/**
 * Ein Loop-Werkzeug, dessen Ergebnis nur der Browser liefern kann
 * (`check_sharepic` braucht das gerenderte Bild). Der Zug pausiert mit einem
 * `client_tool`-Interrupt für `clientToolName`; die Fortsetzung macht aus dem
 * Ergebnis das tool-result des zurückgehaltenen Aufrufs.
 */
export interface PendingClientToolRequest {
  /** Der zurückgehaltene Loop-Aufruf — bekommt beim Fortsetzen sein Ergebnis. */
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  /** Das Browser-Werkzeug, das der Client ausführen soll (`render_sharepic`). */
  clientToolName: string;
  clientArgs: Record<string, unknown>;
}

/**
 * What an MCP connector tool call yields: EITHER text content OR an error
 * string — never both. `mcpCatalog.ts`'s `dynamicTool` returns exactly this
 * shape (`{ content } | { error }`), so it is the contract the repair writer
 * relays from and reports on. A discriminated union (not a loose bag) so the
 * relay code can't silently confuse "the connector returned an empty string"
 * with "there is no content field" — the exact ambiguity behind a synth that
 * falsely claims "kein Zugriff" after a tool ran OK.
 */
export type McpToolResult =
  | {
      content: string;
      /** Taken off by `wrapToolsForLoop` before card and persistence, see toolImages.ts. */
      modelImages?: McpResultImage[];
    }
  | { error: string };

/** Normalized read of a persisted step's result as an MCP outcome. */
export interface McpResultView {
  ok: boolean;
  /** The (possibly empty) text the connector returned. '' when `ok` is false. */
  content: string;
  /** The error text when `ok` is false; null otherwise. */
  error: string | null;
}

/**
 * Read a persisted step's `result` as an MCP outcome. Tolerant of the untyped
 * `Record<string, unknown>` persistence shape (results are stored generically
 * across all tool families), but funnels every MCP consumer through ONE reader
 * so "empty content" vs "error" vs "missing field" is decided in a single place.
 */
export function readMcpResult(result: Record<string, unknown> | undefined): McpResultView {
  const err = result?.error;
  if (err != null && err !== '') return { ok: false, content: '', error: String(err) };
  const raw = result?.content;
  const content = raw == null ? '' : typeof raw === 'string' ? raw : JSON.stringify(raw);
  return { ok: true, content, error: null };
}

/** So beginnt das Ergebnis eines Aufrufs, dessen Freigabe die Person verweigert hat. */
export const DENIED_PREFIX = 'Vom Nutzer abgelehnt';

/** Bounds for a single loop turn. */
export interface LoopBudget {
  /** Max LLM steps (each tool round trip is one step). */
  maxSteps: number;
  /**
   * Budget for the TOOL work — searching, scraping, generating artifacts.
   *
   * SOFT: spending it strips the tools and tells the model to answer with what
   * it has (the same door `forceFinish` already opens on the step limit). It
   * used to be a hard `AbortSignal.timeout` over the whole turn, which meant it
   * could fire while the answer was being written: the stream was torn down
   * mid-word and the stump shipped as if it were the finished answer. Observed
   * live on both turns of a QA session that created an artifact first — a sheet
   * or PDF eats 30–60s here, so the writer started with the clock nearly spent.
   */
  wallClockMs: number;
  /**
   * Absolute ceiling for the turn — the only HARD abort left. Deliberately far
   * above `wallClockMs`: it exists so a wedged provider cannot hang a request
   * forever, not to pace the answer. Writing is guarded by its own idle
   * deadline (SYNTH_IDLE_DEADLINE_MS), which catches a dead lane in 20s without
   * punishing a slow but live one.
   */
  hardCapMs: number;
  /** Per tool-call execution timeout. */
  perCallTimeoutMs: number;
}

export const DEFAULT_LOOP_BUDGET: LoopBudget = {
  // 8 leaves room for a multi-topic turn (up to 6 searches, MAX_SEARCH_CALLS)
  // plus a step to answer, without force-finishing mid-coverage.
  maxSteps: 8,
  wallClockMs: 120_000,
  hardCapMs: 300_000,
  perCallTimeoutMs: 20_000,
};

/**
 * Tools whose honest runtime does not fit the generic per-call budget.
 *
 * `research` runs a multi-source deep pass (planning → several searches →
 * synthesis) and was measured live at 16.5s — only 3.5s under the generic 20s
 * cap. Under load that cap kills a legitimate research call, and the turn sees
 * it merely as "tool failed", so the answer silently loses its sources.
 *
 * Raised for these tools ALONE, not globally: the generic 20s is what keeps a
 * hung backend from eating the whole turn, and `maxSteps` × 30s would exceed
 * the wall clock. The wall clock stays the outer bound either way.
 *
 * The generation tools are the second class, and for them 20s was never
 * reachable: each is a separate structured LLM call over a long brief, with a
 * bounded repair attempt behind it. Live on 02.08.2026 `create_pdf` and
 * `create_presentation` timed out on EVERY attempt — after which the failure cap
 * tripped, the loop force-started a THIRD generation, and the abandoned second
 * one quietly finished and wrote its document anyway. The user waited 190s for a
 * turn that reported failure and produced an artifact by accident.
 *
 * 90s is the honest ceiling for one generate + one repair; a generation tool is
 * idempotent per turn (`state.createdDocument`), so this cannot stack.
 */
/**
 * Tools that receive the TURN abort signal (Stop, disconnect, hard cap, pause
 * gates) in addition to their own per-call timeout. Opt-in, because that
 * signal also fires when a sibling call pauses for approval or a question —
 * a generation tool would then skip its commit mid-run. Listed here only:
 * long-running tools billed per step that must stop when the person stops.
 */
export const TURN_ABORTABLE_TOOLS: ReadonlySet<string> = new Set(['website_erkunden']);

export const TOOL_TIMEOUT_OVERRIDES_MS: Record<string, number> = {
  research: 30_000,
  // Ein Planer-Aufruf auf Mistral Large 4 vor der Rechnung. Live 18.11.2026 kam
  // das Ergebnis mehrfach 5–11 s NACH der 20-s-Frist an und wurde
  // verworfen. Die Längenzählung braucht den Planer nicht mehr (`textlaenge`);
  // die Frist gilt den Plänen, die lang werden dürfen (Angaben nachrechnen).
  rechnen: 45_000,
  // Codegen (Mistral, ~5–15 s) plus ein Sandbox-Lauf (~3 s, bis 60 s) plus
  // Plausibilitätsprüfung — nur in der App; im Browser hält das Gate den Aufruf.
  tabelle_auswerten: 90_000,
  // Ein echter Browser-Lauf: der Dienst deckelt ihn bei 170 s und schickt dann
  // ein Teilergebnis; 10 s Luft für Bilder speichern und den Rückweg.
  website_erkunden: 180_000,
  // Ein ganzes Notebook durchsuchen und dazu Postgres + Qdrant für jede Quelle —
  // bei großen Notebooks mehr als die Standardfrist. grep/stats lesen bis zu
  // 4 Mio. Zeichen, stats mit Lemmata wartet dazu bis 30 s auf den NLP-Dienst.
  notebook_quellen: 45_000,
  // A long text is several provider requests plus an ffmpeg encode, and the
  // provider runs them one at a time (#3208). Idempotent per turn, so this
  // cannot stack either.
  vertonen: 120_000,
  create_pdf: 90_000,
  // Text synchronously (~10–20 s) plus a budget check; the illustrations are
  // painted after the turn, so they do not count against this.
  create_explainable: 90_000,
  create_presentation: 90_000,
  create_document: 90_000,
  create_sheet: 90_000,
  create_board: 90_000,
  // The spec path drafts the whole creator sharepic again (two Gemma calls,
  // painters for scenes/illustrations): 30–90 s measured on the creator itself.
  // One per turn (editorTools refuses a second), so this cannot stack.
  edit_current_sharepic: 120_000,
  // Dieselbe Neuzeichnung; höchstens zwei pro Zug (sharepicLoopTools).
  edit_sharepic: 120_000,
  // Planner call (Mistral Medium) plus the Hocuspocus queue write.
  edit_sheet: 60_000,
  // Planner call plus the Yjs round trip to Hocuspocus.
  edit_presentation: 60_000,
  // One structured rewrite of the whole page (Gemma 4, same lane as creation).
  edit_explainable: 90_000,
  // Read + exact replacements + the Hocuspocus write; no model call.
  edit_document_text: 30_000,
  // Der Entwurf eines neuen Creator-Sharepics, dieselben Maler wie oben.
  sharepic: 120_000,
  // FLUX bei BFL: live 11.10.2026 37 s für ein Bild — nach 20 s abgeschrieben,
  // malte es unsichtbar zu Ende. Einmal pro Zug (`generate_image` idempotent).
  generate_image: 90_000,
  // FLUX image-to-image plus zwei Vision-Beschreibungen (`imageEditNode`).
  edit_image: 120_000,
  // Bundestag: `parlament_lesen` hat sein eigenes Budget (CHAT_BUDGET.deadlineMs =
  // 70 s: Fenster à ~60k Token plus PDF-Rückfall); die 20 s schrieben jeden Lauf
  // mit mehreren unbekannten Drucksachen ab, während er im Hintergrund weiterzahlte.
  // `bundestag` plant (ein Modellaufruf), prüft Deskriptoren und fragt DIP über
  // einen einzigen, getakteten Client — unter Last mehr als 20 s.
  // Map-Reduce über ein Dokument, das nicht ganz in den Prompt passt: mehrere
  // Modellaufrufe nacheinander. Live 06.11.2026 41 s für 30 Seiten — nach 20 s
  // verworfen, die Antwort war die Leerfloskel.
  summarize: 90_000,
  parlament_lesen: 80_000,
  bundestag: 40_000,
  bundestag_reden: 40_000,
  // PARDOK-Volltext auf einen Namen: 36 s gemessen (09.11.2026), auch mit Zeitraum. Der
  // Aufruf hat seine eigene Frist (`landtagTool.ts`, dieser Wert minus Rand) und bricht
  // alles ab, was hängt — die Schleife wartet also höchstens so lange.
  landtag: 45_000,
  // Index plus ein Live-Abruf je Parteitag (Frist 6 s, `services/antragsgruen/live.ts`).
  antragsgruen: 30_000,
  antragsgruen_lesen: 30_000,
  antragsgruen_auswerten: 30_000,
  // Nur die Adressprüfung bei antragsgruen.de (Frist 20 s, `hosting/formClient.ts`).
  antragsgruen_seite_anlegen: 25_000,
  // Nur die Liste der eigenen Seiten; eingereicht wird erst nach der Bestätigung.
  antragsgruen_antrag_stellen: 10_000,
  // Lesen meldet sich bei Antragsgrün an (Login, Admin-Prüfung, Tagesordnung).
  antragsgruen_tagesordnung: 30_000,
  // Login, Admin-Prüfung, Antragsliste; beim Lesen eines Antrags dazu Token, JSON und Seite.
  antragsgruen_seite_lesen: 30_000,
  // Drei Formularschritte bei nuudel (je Frist 20 s, `webForms/formClient.ts`).
  nuudel_umfrage_anlegen: 70_000,
  // Ein CSV-Abruf.
  nuudel_umfrage_lesen: 25_000,
  // Admin-Seite, CSV (Stimmen), je Änderung ein Aufruf, Admin-Seite zur Probe.
  nuudel_umfrage_bearbeiten: 90_000,
  // Admin-Seite, Rückfrage, Bestätigung, Probe.
  nuudel_umfrage_loeschen: 70_000,
  // Liste oder Entwurf aus Hocuspocus plus Probelauf des Veröffentlichens.
  sites_lesen: 20_000,
  // Die ganze Generierung (Lane `website`) samt Stockbildern, dann das Anlegen.
  site_anlegen: 150_000,
  // Ohne Modell: Prüfen, Bildpfad, Anlegen.
  site_form_anlegen: 30_000,
  // Bildauflösung (Stockbild-Auswahl je `stock:`), Operationen, Gliederung danach.
  site_bearbeiten: 60_000,
  // Die ganze Generierung wie site_anlegen, dann eine Operationsliste.
  site_neu_aufbauen: 150_000,
  site_veroeffentlichen: 20_000,
  blog_lesen: 15_000,
  // Bilder im Text: je Stockbild eine Suche.
  blog_artikel_schreiben: 60_000,
  blog_artikel_veroeffentlichen: 15_000,
  blog_artikel_loeschen: 15_000,
  // Einstellungen, Notebook-Liste (Qdrant) und der Verfügbarkeits-Befund.
  chatbot_lesen: 15_000,
  terminumfragen_lesen: 15_000,
  terminumfrage_anlegen: 15_000,
  terminumfrage_bearbeiten: 15_000,
  terminumfrage_antworten: 15_000,
  // Je Kalender und Monat ein Abruf, nebeneinander.
  terminumfrage_kalender_abgleichen: 30_000,
  terminumfrage_teilen: 15_000,
  terminumfrage_festlegen: 15_000,
  terminumfrage_loeschen: 15_000,
  // Fünf Quellen nebeneinander, die langsamste (externe Kalender) bis 15 s.
  kalender_lesen: 25_000,
  meetings_lesen: 20_000,
  meeting_aufgaben_uebernehmen: 20_000,
  meeting_teilen: 20_000,
  termin_anlegen: 20_000,
  termin_bearbeiten: 20_000,
  termin_loeschen: 20_000,
  chatbot_einrichten: 20_000,
  chatbot_entfernen: 15_000,
};

/**
 * Catalog keys of the loop's open-artefact edit tool. A creator sharepic whose
 * spec rides the request mounts `edit_current_sharepic` INSTEAD of
 * `edit_document` — never both — so readers that look for "the edit tool" ask
 * for either name.
 */
export const EDIT_TOOL_NAMES = ['edit_document', 'edit_current_sharepic'] as const;
export type EditToolName = (typeof EDIT_TOOL_NAMES)[number];

/**
 * The name the edit tool is mounted under this turn: a canvas that carries its
 * creator spec (`currentCanvas.sharepic`) edits through the spec path, every
 * other surface — and a canvas without a valid source — through `edit_document`.
 */
export function editToolNameFor(
  state: Pick<ChatGraphState, 'editToolSurface' | 'currentCanvas'>
): EditToolName {
  return state.editToolSurface === 'canvas' && state.currentCanvas?.sharepic
    ? 'edit_current_sharepic'
    : 'edit_document';
}

/**
 * Tools whose args are structured (IDs, enums, board/task fields) rather than
 * a free-text search query. The near-duplicate Jaccard/subset heuristic in
 * `loopGuards.ts` is tuned for re-phrased search queries — for these tools
 * legitimate follow-up calls (another card, a different board field) share
 * most tokens with a prior call and get wrongly rejected as "too similar".
 * MCP/connector tools already skip this heuristic via `serverNameFor`
 * (`wrapTools.ts`); these are its internal-tool equivalent.
 */
export const NEAR_DUPLICATE_EXEMPT_TOOLS: ReadonlySet<string> = new Set([
  'create_board',
  // Zwei Absätze desselben Flyers teilen sich fast jedes Token — jeder Aufruf
  // ist trotzdem eine eigene, bezahlte Übersetzung.
  'text_uebersetzen',
  'boards_tasks',
  'documents',
  'read_artifact',
  'notebooks',
  // list → outline → read auf dieselbe sourceId: nur action und Navigation unterscheiden sie.
  'notebook_quellen',
  'memory',
  // get → content auf dasselbe Projekt teilen sich bis auf die action jedes Token.
  'groups',
  // get → pause → run_now auf dieselbe taskId: nur die action unterscheidet sie.
  'recurring_tasks',
  // get → update → share_to_group auf denselben identifier: nur die action unterscheidet sie.
  'user_agents',
  // get → update → add_examples → delete auf dieselbe mention: nur die action unterscheidet sie.
  'recipes',
  // Ein korrigierter Wiederholungsauftrag ähnelt dem gescheiterten naturgemäss;
  // die Wiederholungen begrenzt MAX_FAILED_RUNS im Werkzeug selbst.
  'tabelle_auswerten',
  // Die korrigierte Abrechnung und das fertige Formular unterscheiden sich von der
  // Vorschau nur in einem Feld — live 31.12.2026 dreimal blockiert.
  'reisekosten_abrechnung',
  // Strukturierte Filter: eine Verfeinerung („Wasserstoff" + Typ Antrag) enthält
  // alle Wörter der ersten Suche und galt als Duplikat — live fünfmal blockiert,
  // der Turn endete ohne Lesen. Das Rezept verlangt genau dieses Eingrenzen.
  'bundestag',
  // Ein zweiter Lese-Aufruf mit weiteren Refs teilt Quelle und Frage mit dem ersten.
  'parlament_lesen',
  // Gleiches Thema, anderer Redner oder Zeitraum: die Verfeinerung teilt die Wörter.
  'bundestag_reden',
  // Wie `bundestag`: die Verfeinerung (Fraktion, Art, Zeitraum) teilt die Wörter der ersten Suche.
  'landtag',
  'nationalrat',
  // Filterverfeinerung (Parteitag, Antrag, Antragsteller*in) teilt die Wörter der ersten Suche.
  'antragsgruen',
  'antragsgruen_lesen',
  'antragsgruen_auswerten',
  // Lesen und dann Setzen der Tagesordnung tragen fast dieselben Argumente
  // ({seite} gegen {seite, punkte}); als Duplikat blockiert, kündigte das Modell
  // die Änderung nur an (dev bypass 16.11.2026).
  'antragsgruen_tagesordnung',
  // Erst die Liste, dann ein Antrag: dieselbe Seite, ein Argument mehr.
  'antragsgruen_seite_lesen',
  'antragsgruen_antrag_stellen',
  'antragsgruen_seite_anlegen',
  // Erst die Lage, dann derselbe Abruf mit Thema, Land oder Zeitraum: die Verfeinerung
  // trägt die Argumente der ersten Frage mit.
  'briefing_lesen',
  // Dasselbe für Posts: erst die Woche, dann ein Konto oder eine Plattform dazu.
  'social_posts_lesen',
  // Erst lesen oder eine Uhrzeit, dann eine korrigierte: fast dieselben Argumente.
  'friend_einstellungen',
  // Ein korrigierter Termin oder eine zweite Umfrage teilt fast alle Argumente.
  'nuudel_umfrage_anlegen',
  // Erst die jüngste, dann eine andere über ihren Titel: ein Argument Unterschied.
  'nuudel_umfrage_lesen',
  // Erst ohne, dann nach dem Ja der Person mit `stimmen_verwerfen`.
  'nuudel_umfrage_bearbeiten',
  // Erst die Liste, dann eine Website; nach einer Änderung dieselbe Website noch einmal.
  'sites_lesen',
  // Nach `changed` (veralteter Lesestand) dieselbe Änderung mit neuen revs.
  'site_bearbeiten',
  // Erst die Liste, dann eine Umfrage; ein korrigierter Termin teilt fast alle Argumente.
  'terminumfragen_lesen',
  'terminumfrage_anlegen',
  'terminumfrage_bearbeiten',
  'terminumfrage_antworten',
  // Die nächste Woche statt dieser; die Liste, dann ein Meeting, dann das Transkript in Teilen.
  'kalender_lesen',
  'meetings_lesen',
  // Zwei Termine hintereinander teilen fast alle Argumente.
  'termin_anlegen',
  'termin_bearbeiten',
  'termin_loeschen',
]);
