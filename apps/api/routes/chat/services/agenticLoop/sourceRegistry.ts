/**
 * Per-turn source accumulator for the agentic loop.
 *
 * Search-family tools push their raw results here as they run. The registry
 * keeps a stable, de-duplicated ordering and is the SINGLE source of the `[N]`
 * numbering: the model is shown numbered snippets (`[N] title — snippet`), and
 * `getCitations()` projects citations in the SAME order with the SAME ids.
 *
 * Critically it does NOT delegate numbering to `buildCitations` — that function
 * groups by document, re-sorts by relevance and caps at `MAX_SOURCES` (20),
 * none of which preserve the incremental order the model cited against. Instead we project
 * each already-numbered result individually (reusing `buildCitations` per item
 * for the projection shape only) and stamp the registry index as the id. Empty-
 * content results are skipped at register time so a numbered snippet always maps
 * to a real citation (buildCitations drops empty-content sources — skipping them
 * up front keeps `[N]` in lockstep).
 */
import { isPartialCoverage } from '@gruenerator/contracts';

import { buildCitations } from '../../../../agents/langgraph/ChatGraph/nodes/citationUtils.js';
import {
  INSTRUCTION_HIERARCHY_RULE,
  embedUntrusted,
} from '../../../../services/ai/untrustedContent.js';
import { PRIORITY_RULE, sourcePriorityPart } from '../../../../services/search/contextSummary.js';
import { citedReferenceIds } from '../../../../services/search/SearchResultProcessor.js';
import { applyContextCap } from '../../../../utils/contextCap.js';

import type { Citation, SearchResult } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { SourceCoverage } from '@gruenerator/contracts';

/**
 * How much of each result's content the model sees per snippet line. It's the
 * only grounding text the model gets — the tool return drops the raw content —
 * so this number IS the retrieval quality ceiling.
 *
 * 320 was below our own chunk size: documents are indexed at 400-500 tokens
 * (~1400-1750 chars), so we embedded, stored and searched a chunk and then
 * showed the model a quarter of it. Numeric and tabular answers landed just
 * past the cut, and the model reported "dazu steht nichts in den Quellen"
 * while the citation chip pointed at the right document.
 *
 * 1500 covers a whole chunk. For reference, neither Open WebUI nor LobeChat
 * truncates a retrieved source at all — they bound retrieval by COUNT
 * (top_k 3 / 30 items) and let the chunk size do the limiting.
 *
 * Tools with longer prose can still raise it per registration (`snippetChars`).
 *
 * Nachtrag 24.08.2026: „1500 covers a whole chunk" stimmte hier, aber nicht am
 * Eingang — die Suche hatte jeden Chunk vorher auf `CONTENT_MAX_EXCERPT_LENGTH`
 * = 300 Zeichen geschnitten, also kam nie ein ganzer Chunk an, den diese Zahl
 * hätte abdecken können. Gemessen: 21 118 Zeichen Dokument → 3000 (10 × 300)
 * → 1500, macht 7 %. Der untere Deckel steht jetzt bei 1500 und wird von
 * `searchExcerptBudget.vitest.ts` an der Chunk-Größe festgehalten. Wer diese
 * Zahl hier ändert, prüft die andere mit — allein wirkt keine von beiden.
 */
const SNIPPET_CHARS = 1500;

/**
 * Budget for the WHOLE source block handed to the synth, across all sources.
 *
 * Sized against the ONE turn that legitimately needs the most: `tiefenrecherche`
 * returns 20 hits, of which the loop reads the top 3 (see `toolCatalog`), so
 * 3×4000 + 17×1500 = 37 500 is the largest block a single search can honestly
 * produce. 38k covers it exactly.
 *
 * The old 18k predates both. It was set when 12 sources at 1500 was the widest
 * case, and it silently undid the two changes made since: a `tiefenrecherche`
 * turn at 20×1500 = 30k already tripped the shared shrink and was handed back
 * 900 chars per source — so the deep tier's raised snippet budget never once
 * reached the model, and a crawl added on top would have been shrunk away at
 * the same step.
 *
 * Not a context-window constraint at either value: 38k ≈ 10 900 tokens is 9 % of
 * the smallest synth lane (`CTX_VERDIGADO` 120k) and 4 % of Mistral's 262k. What
 * it bounds is unbounded GROWTH — carried sources are re-seeded every turn, so
 * without a ceiling a long research thread grows the synth prompt forever. That
 * backstop is intact: at most 10 carried (`getRecentThreadSources`) plus 20 fresh
 * is 45k, still above this, so the shrink still fires where it was meant to.
 * Above the budget every source keeps its number and its line and they shorten
 * together — see `renderAll`.
 */
const SOURCE_BLOCK_CHARS = 38_000;

/** Floor for the shared cap. Below this a snippet stops being evidence and
 *  becomes a headline, and the model starts reporting "dazu steht nichts in den
 *  Quellen" — the failure SNIPPET_CHARS was raised to 1500 to fix. */
const MIN_SNIPPET_CHARS = 500;

const contentLength = (e: { result: SearchResult }): number => (e.result.content ?? '').length;

export interface SourceRegistry {
  /** Add raw results (search/web/research/examples). Returns the numbered
   *  snippet block for exactly the newly-added results so the calling tool can
   *  hand it back to the model. `snippetChars` raises the per-line content cap
   *  for these results (default 320) — honored in `renderAll` too.
   *  `inventory`: Bestandszeilen (eine `list` mit Titel und Datum), keine
   *  Recherche — zitierbar, aber aus `freshSize` heraus wie der Vorab-Abruf.
   *  Eine 20-zeilige Liste füllte sonst `MAX_SOURCES` und sperrte danach
   *  `web_search` und `scrape_url` per `search_budget` (Beta 28.09.2026). */
  register(results: SearchResult[], opts?: { snippetChars?: number; inventory?: boolean }): string;
  /**
   * Seed sources gathered in EARLIER turns (cross-turn rehydration).
   *
   * Numbered and citable exactly like this turn's own results. They used to be
   * a separate UNNUMBERED block with the model explicitly forbidden to mark
   * them — which made the SAME follow-up citable or uncitable depending only on
   * whether the turn happened to route through the loop or the single-pass
   * path (`carryThreadSourcesIfNeeded` cites them). The user-visible effect was
   * an answer that read as researched and pointed at nothing.
   *
   * The original worry — a `[N]` chip the UI cannot back — does not apply:
   * carried sources are projected into `getCitations()` and re-persisted via
   * `getResults()` just like fresh ones, so every marker has a chip and every
   * chip has a row. What they must NOT do is count as this turn's research:
   * `freshSize` (not `size`) is what the loop guards budget against.
   *
   * Order matters only in that the numbering is positional — seeded first, they
   * occupy the low numbers, and `register()` continues from there.
   */
  seedCarried(results: SearchResult[]): void;
  /**
   * Der Vorab-Abruf der angehängten Dokumente (`seedAttachedDocuments`).
   *
   * Zitierbar und in der Numerierung wie jede andere Quelle dieses Turns — der
   * Schreiber soll sie belegen können. Aber NICHT die Recherche des Planers:
   * die Wächter budgetieren gegen `freshSize`, und beide Stellen, die das tun,
   * urteilen über SEIN Verhalten. (Bis 11/2026 erzwang `emptyResultFallback`
   * die Websuche, wenn die interne Suche leer blieb — mit den geseedeten
   * Passagen im Zähler wäre sie ausgeblieben.) `checkSearchBudget` deckelt bei `MAX_SOURCES` (20): zwölf
   * geseedete Chunks nähmen 60 % davon weg, bevor der erste Aufruf läuft.
   *
   * Findet der Planer denselben Chunk später selbst, zählt er ab dann als seine
   * Recherche — dieselbe Regel wie bei `prior`.
   *
   * `snippetChars` deckelt wie bei `register` — der Aufrufer reicht
   * `ATTACHED_DOC_SNIPPET_CHARS` durch; ohne Angabe gilt das Standardmass.
   */
  seedAttached(results: SearchResult[], snippetChars?: number): string;
  /**
   * A per-turn OUTCOME line: a write happened, a confirmation was requested, a
   * lookup came back empty. The split-mode synth sees no tool returns, so this
   * is its only channel for "what actually happened" — but it is NOT a source.
   *
   * Kept out of the numbered entries (and therefore out of citations, persistence and
   * `renderReference`) because it used to be in: a Kanban confirmation line
   * registered as a source, was persisted as this turn's `searchResults`, and a
   * later "mach ein PDF draus" was briefed with it as the only research in
   * scope. The generated PDF's entire content was that log line, cited as [1].
   */
  note(title: string, content: string): void;
  /** Prior-turn sources currently seeded (drives the honesty note). */
  readonly carriedSize: number;
  /** Was der PLANER diesen Turn selbst geholt hat. Die Wächter budgetieren
   *  dagegen, nicht gegen `size` — weder mitgeführte Recherche (`prior`) noch
   *  der Vorab-Abruf der Anhänge (`seeded`) sind seine Arbeit. Zählte man sie
   *  mit, bekäme ein Folge-Turn gesagt, er habe „schon genug gefunden", und die
   *  Websuche bliebe aus. */
  readonly freshSize: number;
  /** All accumulated results (capped) for persistence/UI — what `answer` cites
   *  first (stamped `cited`), then this turn's own, then the carried ones, so a
   *  long carry can never push fresh research out of the capped slice and a
   *  thorough turn can never push out the sources its answer stands on. */
  getResults(limit?: number, answer?: string): SearchResult[];
  /** The full numbered snippet block for ALL accumulated results — injected into
   *  the synthesizer's context in the planner/executor split (the synth model
   *  has no tools, so it can't see results via tool returns). Carried
   *  (prior-turn) sources sit in the same numbering, marked as such. */
  renderAll(): string;
  /**
   * Numbered snippet block of carried (prior-turn) + this-turn sources, deduped —
   * the grounding reference handed to the edit op-planner so a "trag die Zahlen
   * ein" turn sees the research even when the search ran turns ago. Falls back to
   * this turn's sources only when nothing was carried.
   */
  renderReference(): string;
  /** Citations over all accumulated results — numbering matches the snippets. */
  getCitations(): Citation[];
  readonly size: number;
}

/**
 * Was zwei Treffer zu DERSELBEN Quelle macht.
 *
 * Für gruppierte Dokumenttreffer ist das die Dokument-ID, und nur sie. Der
 * Inhaltsanfang darf hier nicht hinein: eine Suche liefert je Dokument EINEN
 * Treffer aus den besten Chunks dieser Anfrage (`groupAndRankHybridResults`),
 * und die wechseln von Turn zu Turn. Live am 24.08.2026 belegte eine einzige
 * angehängte PDF darum zwei Quellenplätze — einmal mitgeführt, einmal frisch —
 * und bekam zwei Zitatnummern für eine Datei.
 *
 * Der `chunkIndex` bleibt aus demselben Grund draussen, obwohl er danebensteht:
 * er benennt den besten Chunk DIESER Anfrage, nicht das Dokument.
 *
 * Ohne Dokument-ID bleibt es beim Inhaltsanfang. Er steht dort nicht aus
 * Bequemlichkeit, sondern weil Treffer ganz ohne `url` sonst alle auf `'::'`
 * kollabieren würden.
 */
function resultKey(r: SearchResult): string {
  // Ausnahme: eine Fundstelle mit Zeichenbereich (`notebook_quellen`) IST eine
  // bestimmte Stelle, kein bester Chunk einer Anfrage — zwei Stellen aus einer
  // Quelle sind zwei Belege. Nur wer `charStart` setzt, landet hier.
  if (isPassage(r)) {
    return `${sourceKey(r)}::${r.charStart ?? ''}::${r.chunkIndex ?? ''}`;
  }
  return sourceKey(r) ?? `${r.url ?? ''}::${r.title ?? ''}::${(r.content ?? '').slice(0, 80)}`;
}

/** Die Quelle hinter einem Treffer, ohne Fundstelle — `null` ohne Dokument-ID. */
function sourceKey(r: SearchResult): string | null {
  return r.documentId ? `doc::${r.collectionId ?? ''}::${r.documentId}` : null;
}

function isPassage(r: SearchResult): boolean {
  return Boolean(r.documentId) && 'charStart' in r;
}

/**
 * Numbered source block for results that never went through a registry — the
 * single-pass create turns, which have no loop and therefore no registry, read
 * their prior research straight from the thread. Same line shape as the loop's
 * blocks so the artifact prompts only ever have to recognise one format.
 */
export function renderSourceLines(results: SearchResult[], cap = SNIPPET_CHARS): string {
  return results
    .filter((r) => (r.content ?? '').trim())
    .map((r, i) => snippetLine(i + 1, r, cap))
    .join('\n');
}

/**
 * Appends a numbered source block to a generation brief. The single place that
 * phrases it, so the artifact prompts (PDF/deck/sheet) can match on the exact
 * shape they're told to expect. Returns the brief unchanged when there is
 * nothing to append.
 */
export function withResearchedSources(brief: string, sourcesBlock: string): string {
  if (!sourcesBlock.trim()) return brief;
  // A brief is a bare user message to a generator that has no system prompt of
  // ours — so when the block arrives delimited (renderAll), the delimiter has to
  // arrive with its meaning attached. Callers passing an undelimited block
  // (renderReference, renderSourceLines) get the old wording unchanged.
  const rule = sourcesBlock.includes('<untrusted_content') ? INSTRUCTION_HIERARCHY_RULE : '';
  return `${brief}\n\nNutze diese recherchierten Quellen für die Inhalte:\n${sourcesBlock}${rule}`;
}

/** ISO timestamp → `YYYY-MM-DD`, or '' when the source carries no usable date.
 *  Day precision on purpose: an hour in a snippet line reads like data we do
 *  not have. */
function publishedDay(r: SearchResult): string {
  const raw = r['publishedDate'];
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

// The URL and the publication date are part of the line because this block is
// the ONLY view of a source any writing model gets.
//
// Without the URL an artifact tool (PDF, deck, sheet) can cite `[N]` but is
// structurally unable to reproduce the original link — "erstelle ein PDF mit den
// Originalquellen" then yields placeholder URLs. `[N]` stays the citation
// marker; the URL is the payload behind it.
//
// Without the date the model cannot tell a 2023 page from last week's, so a
// stale "ist Bundesminister" arrives looking exactly as current as the
// correction — which is how an answer reported a mandate given up months
// earlier. The ranking already reads `publishedDate` (recencyBoost); showing it
// closes the gap between what ranks the sources and what writes the answer.
/** `S. 2` oder `S. 2–3`, wenn die Fundstelle über einen Seitenwechsel reicht. */
function pageLabel(r: SearchResult): string | null {
  const from = r.pageNumber;
  if (typeof from !== 'number' || from <= 0) return null;
  const to = r.pageTo;
  return typeof to === 'number' && to > from ? `S. ${from}–${to}` : `S. ${from}`;
}

/**
 * Was eine Quellenzeile vom Inhalt zeigt: der gekürzte Text und wie viele
 * Zeichen von `content` das sind. Die Zeile zeigt Leerraum zusammengezogen —
 * gezählt wird trotzdem in `content`-Zeichen, sonst stimmte das Verhältnis zur
 * Originallänge nicht.
 */
function snippetBody(r: SearchResult, cap: number): { body: string; readChars: number } {
  const content = r.content ?? '';
  const flat = content.replace(/\s+/g, ' ').trim();
  const body = applyContextCap(flat, cap, 'sourceRegistry:snippet', false);
  const readChars =
    flat.length === 0 || body.length >= flat.length
      ? content.length
      : Math.round((content.length * body.length) / flat.length);
  return { body, readChars };
}

/** Wo der gezeigte Inhalt im Originaltext liegt — eine Fundstelle beginnt bei
 *  ihrem `charStart`, alles andere am Anfang. */
function shownRange(r: SearchResult, readChars: number): [number, number] {
  const start = typeof r.charStart === 'number' && r.charStart > 0 ? r.charStart : 0;
  return [start, start + readChars];
}

/**
 * Die Abdeckung einer Quelle aus den gezeigten Bereichen — oder `undefined`, wo
 * nichts bekannt ist. Bekannt ist sie, wenn der Erzeuger die Originallänge
 * mitgibt (`totalChars`) oder wenn der Inhalt eine ganze Quelle ist und wir ihn
 * selbst gekürzt haben. Eine Fundstelle ohne `totalChars` bleibt offen: ihre
 * Länge sagt nichts über das Dokument.
 */
function coverageOf(
  r: SearchResult,
  ranges: ReadonlyArray<[number, number]>
): SourceCoverage | undefined {
  const declared = typeof r.totalChars === 'number' && r.totalChars > 0 ? r.totalChars : null;
  const total = declared ?? (isPassage(r) ? null : (r.content ?? '').length);
  if (!total) return undefined;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  let read = 0;
  let end = 0;
  for (const [from, to] of sorted) {
    const a = Math.max(from, end);
    const b = Math.min(to, total);
    if (b > a) read += b - a;
    end = Math.max(end, to);
  }
  read = Math.min(read, total);
  // Nur melden, was eine Aussage trägt: eine erklärte Länge immer, eine
  // abgeleitete nur, wenn wirklich gekürzt wurde.
  if (!declared && read >= total) return undefined;
  return { readChars: read, totalChars: total };
}

const formatChars = (n: number): string => n.toLocaleString('de-DE');

/**
 * Der Vermerk für einen Weg, der Quellen ohne Registry in den Prompt schreibt
 * (`respondNode`, Einzeldurchlauf): `shownChars` von `totalChars` gezeigt.
 * Dieselbe Formulierung wie in der Quellenzeile, damit beide Wege dem Modell
 * dasselbe sagen. Leer, wenn nichts fehlt.
 */
export function partialSourceMark(shownChars: number, totalChars: number | undefined): string {
  if (!totalChars || totalChars <= 0) return '';
  return coverageMark({ readChars: Math.min(shownChars, totalChars), totalChars }).trim();
}

/** `[gelesen: 8.000 von 61.000 Zeichen]` — nur, wenn etwas fehlt. Steht vor dem
 *  Inhalt, damit das Modell es liest, bevor es den Inhalt für das Ganze hält. */
function coverageMark(coverage: SourceCoverage | undefined, readable = false): string {
  if (!coverage || !isPartialCoverage(coverage)) return '';
  // Wo der Rest erreichbar ist, sagt der Vermerk auch wie — live 26.11.2026
  // las Gemma „nicht das Ganze", rechnete aber über die eine gezeigte Passage
  // weiter, statt das Dokument zu lesen, das daneben bereitlag.
  const way = readable ? ' – Rest mit dokumente_lesen (abschnitt, wortsuche, zaehlen)' : '';
  return ` [gelesen: ${formatChars(coverage.readChars)} von ${formatChars(coverage.totalChars)} Zeichen, nicht das Ganze${way}]`;
}

/** Eine Quelle aus den angehängten Dokumenten (Vorab-Abruf oder `dokumente_lesen`):
 *  ihr Rest ist mit `dokumente_lesen` lesbar. */
const readableAttachment = (r: SearchResult): boolean =>
  typeof r.documentSourceId === 'string' && r.documentSourceId.length > 0;

/**
 * Die Regel zu gekürzten Quellen. Steht unter JEDEM Block, der eine enthält —
 * Werkzeug-Rückgabe, Vorab-Abruf, Quellenblock des Schreibers. Nur im
 * Quellenblock (`renderAll`) sah sie der einheitliche Modus nie.
 */
const PARTIAL_RULE =
  'Mit „[gelesen: … von … Zeichen, nicht das Ganze]" markierte Quellen hast du nur zum Teil gesehen. Zähle, summiere oder verallgemeinere über sie nicht so, als wäre es das Ganze: lies weiter oder zähle mit dem Werkzeug, das der Vermerk nennt, und sag sonst ausdrücklich, dass deine Angaben nur den gelesenen Teil betreffen.';

function snippetLine(
  index: number,
  r: SearchResult,
  cap = SNIPPET_CHARS,
  prior = false,
  coverage?: SourceCoverage
): string {
  const title = (r.title || r.source || 'Quelle').trim();
  const { body, readChars } = snippetBody(r, cap);
  const shown = coverage ?? coverageOf(r, [shownRange(r, readChars)]);
  const url = typeof r.url === 'string' && r.url.trim() ? ` <${r.url.trim()}>` : '';
  const day = publishedDay(r);
  // Die Seite gehört in die Zeile: der Schreiber im split-Modus sieht nur sie.
  // Ohne sie las er `read seite=2` als Text ohne Seitenangabe und meldete
  // „keine Seitenmarkierungen" (Testserver 24.09.2026).
  const page = pageLabel(r);
  const meta = [day, page].filter(Boolean).join(', ');
  const date = meta ? ` (${meta})` : '';
  const mark = prior ? ` ${PRIOR_MARK}` : '';
  return `[${index}]${mark} ${sourcePriorityPart(r)}${title}${url}${date}${coverageMark(shown, readableAttachment(r))}${body ? ` — ${body}` : ''}`;
}

const PRIOR_MARK = '(frühere Recherche)';

/** Ein Block neu gezeigter Zeilen, mit der Regel darunter, sobald eine gekürzt ist. */
/** Hängt die Regeln an, deren Vermerk im Block steht: Teilauszug, Priorität. */
function withPartialRule(lines: string[], marked: boolean): string {
  const rules = [
    ...(lines.some((l) => l.includes('nicht das Ganze')) ? [PARTIAL_RULE] : []),
    ...(marked ? [PRIORITY_RULE] : []),
  ];
  return [lines.join('\n'), ...rules].join('\n\n');
}
/** A register line as {@link snippetLine} renders it — an answer never contains one. */
const REGISTER_ECHO_RE = /\[\d+\]\s*\(frühere Recherche\)/;
/** A sentence or line that OPENS with a marker: „[1] bezieht sich auf …". */
const LEGEND_ENTRY_RE = /(?:^|[.!?]\s+|\n)(\[\d+\][^\n]*)$/;
/** …and reads like a list entry, not like a claim that opens with its citation
 *  („[1] Laut der Vereinbarung …", review of #5415). */
const LEGEND_SHAPE_RE = /^\[\d+\]\s*(?:bezieht\s+sich|steht\s+für|verweist|[:=–—-])|<https?:\/\//i;
const SOURCES_HEADING_RE =
  /(?:^|\n)[ \t]*(?:#{1,6}[ \t]*|\*\*)?(?:quellen|belege|referenzen)[ \t]*:?[ \t]*(?:\*\*)?[ \t]*:?$/i;

/**
 * Where the answer ends when the writer starts copying the source register out
 * of its prompt, or null. Live 06.11.2026 (#5409) mistral-large-4 answered
 * correctly, then appended a reference list — „[1] bezieht sich auf …", then
 * every carried source with URL and snippet — for 14k chars until the
 * repetition guard fired two minutes later. The `(frühere Recherche)` mark is
 * our own rendering, so its first appearance in the answer is the onset; the
 * cut also drops the legend entries and the heading that opened the list.
 * `from` limits the search to the tail a stream just appended.
 */
export function findSourceEchoCut(text: string, from = 0): number | null {
  const tail = text.slice(Math.max(0, from));
  const match = REGISTER_ECHO_RE.exec(tail);
  if (!match) return null;
  let kept = text.slice(0, Math.max(0, from) + match.index).trimEnd();
  for (;;) {
    const legend = LEGEND_ENTRY_RE.exec(kept);
    if (legend?.[1] == null || !LEGEND_SHAPE_RE.test(legend[1])) break;
    const shorter = kept.slice(0, kept.length - legend[1].length).trimEnd();
    // Never down to nothing: whatever stands before the echo is all the answer.
    if (shorter.length === 0) break;
    kept = shorter;
  }
  const heading = SOURCES_HEADING_RE.exec(kept);
  if (heading && heading.index > 0) kept = kept.slice(0, heading.index).trimEnd();
  return kept.length;
}

/** One entry per source. `prior` is the ONLY thing separating a carried source
 *  from a fresh one — position in this array IS the citation number, so no call
 *  order can desync the model's `[N]` from the chips. */
interface Entry {
  result: SearchResult;
  cap: number;
  prior: boolean;
  /** Aus dem Vorab-Abruf der Anhänge oder einer Bestandsliste, nicht aus einer
   *  Recherche des Planers. Zitierbar wie jede Quelle, aber aus `freshSize` heraus. */
  seeded: boolean;
  /** Was von dieser Quelle in DIESEM Turn gezeigt wurde, als Bereiche im
   *  Originaltext. Daraus wird die Abdeckung — die Vereinigung, nicht der
   *  letzte Wert: zwei gelesene Abschnitte sind mehr als einer. Geteilt unter
   *  allen Einträgen desselben Dokuments (`sourceKey`): zwei Fundstellen sind
   *  zwei Belege mit eigener Nummer, aber gelesen wurde EIN Dokument — jede
   *  meldete sonst nur ihren eigenen Bereich, „20 %" zweimal statt „40 %". */
  ranges: Array<[number, number]>;
}

export function createSourceRegistry(): SourceRegistry {
  const entries: Entry[] = [];
  const indexByKey = new Map<string, number>();
  // Erster Eintrag je Quelle (`sourceKey`), gleich ob ganze Quelle oder Fundstelle.
  const indexBySource = new Map<string, number>();
  // Per-turn outcome lines (see `note`). Never sources.
  const notes: string[] = [];
  // Gezeigte Bereiche je Dokument — siehe `Entry.ranges`.
  const rangesBySource = new Map<string, Array<[number, number]>>();
  // Eigener Schlüssel, nicht `sourceKey`: der bestimmt Nummer und Ersetzung
  // (#3626), die Abdeckung fragt nur „welches Dokument". Treffer aus
  // `dokumente_lesen` tragen nur `documentSourceId`, der Vorab-Abruf beides.
  const rangesFor = (r: SearchResult): Array<[number, number]> => {
    const id =
      r.documentId ?? (typeof r.documentSourceId === 'string' ? r.documentSourceId : undefined);
    const key = id ? `doc::${id}` : null;
    if (!key) return [];
    const shared = rangesBySource.get(key) ?? [];
    rangesBySource.set(key, shared);
    return shared;
  };

  /**
   * Eine ganze Quelle (`list`-Zeile, Gliederung) und eine Fundstelle derselben
   * Quelle sind EINE Quelle: eine Nummer, nicht zwei. Live 23.09.2026 (#3626)
   * bekam jedes Wahlprogramm-Kapitel zwei Nummern, weil `grep` es in einem
   * Turn als Fundstelle und `list` im nächsten als Zeile registrierte. Zwei
   * Fundstellen bleiben dagegen zwei Belege — deshalb übernimmt eine Fundstelle
   * nur einen Eintrag, der selbst noch keine Fundstelle ist.
   */
  const sameSourceIndex = (r: SearchResult): number | undefined => {
    const key = sourceKey(r);
    const index = key ? indexBySource.get(key) : undefined;
    if (index === undefined || !isPassage(r)) return index;
    const entry = entries[index - 1];
    return entry && !isPassage(entry.result) ? index : undefined;
  };

  /** Returns the 1-based number of the entry, whether newly added or already
   *  present. A search that re-finds a carried source must still SHOW it to the
   *  model — under its established number, not as a second chip for one URL. */
  const add = (r: SearchResult, cap: number, prior: boolean, seeded = false): number | null => {
    if (!r || typeof r !== 'object') return null;
    // Skip empty-content results: buildCitations drops them, so numbering
    // them here would desync the model's [N] from done.citations.
    if ((r.content ?? '').trim().length === 0) return null;
    const key = resultKey(r);
    const existing = indexByKey.get(key) ?? sameSourceIndex(r);
    if (existing !== undefined) {
      const entry = entries[existing - 1];
      // A tool with longer prose may re-find a source registered under the
      // default cap — widen rather than show it truncated.
      if (entry && cap > entry.cap) entry.cap = cap;
      // Ein mitgeführter Dokumenttreffer trägt die besten Chunks der FRÜHEREN
      // Anfrage. Wird dasselbe Dokument diesen Turn neu abgerufen, ist der neue
      // Inhalt der zur aktuellen Frage passende — sonst behielte der Eintrag
      // Passagen, die niemand mehr gesucht hat. Nur diese Richtung: frisch
      // ersetzt mitgeführt, nie umgekehrt. Quer zur Fundstelle zählt der Beleg:
      // eine Fundstelle ersetzt die ganze Quelle, nie umgekehrt.
      if (entry && isPassage(r) !== isPassage(entry.result)) {
        if (isPassage(r)) {
          entry.result = r;
          indexByKey.set(key, existing);
        }
      } else if (entry && entry.prior && !prior) {
        entry.result = r;
      }
      // Re-found by a search THIS turn: it is no longer only prior research,
      // so it drops the marker and starts counting toward `freshSize`.
      if (entry && !prior) entry.prior = false;
      // Dasselbe für den Vorab-Abruf: hat der Planer denselben Chunk selbst
      // gefunden, ist er ab jetzt seine Recherche und zählt für die Wächter.
      if (entry && !seeded) entry.seeded = false;
      return existing;
    }
    entries.push({ result: r, cap, prior, seeded, ranges: rangesFor(r) });
    indexByKey.set(key, entries.length);
    const source = sourceKey(r);
    if (source && !indexBySource.has(source)) indexBySource.set(source, entries.length);
    return entries.length;
  };

  /** Rendert die Zeile einer Quelle und vermerkt, was sie zeigt. Jede Stelle,
   *  die dem Modell eine Quelle zeigt, geht hier durch — sonst meldete die
   *  Abdeckung weniger, als das Modell gesehen hat, oder mehr. */
  const lineFor = (index: number, r: SearchResult, cap: number, prior = false): string => {
    const entry = entries[index - 1];
    if (!entry) return snippetLine(index, r, cap, prior);
    const { readChars } = snippetBody(r, cap);
    // Eine Auswertung über den ganzen Text (`dokumente_lesen` zaehlen) hat alles
    // gelesen, auch wenn ihre Zeile nur das Ergebnis zeigt.
    entry.ranges.push(
      r.readsWhole === true && typeof r.totalChars === 'number'
        ? [0, r.totalChars]
        : shownRange(r, readChars)
    );
    return snippetLine(index, r, cap, prior, coverageOf(entry.result, entry.ranges));
  };

  /**
   * Wie viel jede Quelle im Gesamtblock zeigen darf (`renderAll`, `renderReference`).
   *
   * Der Deckel einer Registrierung (`cap`) bemisst die Zeile, die ein Werkzeug
   * SOFORT zurückgibt — im Gesamtblock ist er eine Untergrenze, kein Ziel. Bis
   * 12/2026 kürzte der Block trotzdem jede Quelle auf ihn, auch wenn alles
   * zusammen weit unter `SOURCE_BLOCK_CHARS` lag: eine mitgeführte Quelle aus
   * dem Vorturn (immer 1500) verlor live 73 % (`cap hit: 5648 → 1500`), ein
   * angehängtes Dokument 61 % (`15386 → 6000`), bei einem Block von rund 20k.
   *
   * Darum in drei Stufen, jede nur, wenn die vorige das Budget sprengt:
   * 1. alles passt → jede Quelle ganz;
   * 2. die Deckel passen → der Rest des Budgets geht gleichmässig an die Quellen
   *    über ihrem Deckel (eine gemeinsame Wasserlinie, nie unter den Deckel);
   * 3. nicht einmal die Deckel passen → das klassenbewusste Schrumpfen unten.
   */
  const blockAllowance = (): ((e: Entry) => number) => {
    if (entries.length === 0) return (e) => e.cap;
    const full = entries.reduce((sum, e) => sum + contentLength(e), 0);
    if (full <= SOURCE_BLOCK_CHARS) return (e) => Math.max(e.cap, contentLength(e));

    const atLevel = (level: number) =>
      entries.reduce((sum, e) => sum + Math.min(contentLength(e), Math.max(e.cap, level)), 0);
    if (atLevel(0) <= SOURCE_BLOCK_CHARS) {
      // Höchste Wasserlinie, die noch ins Budget passt.
      let lo = 0;
      let hi = Math.max(...entries.map(contentLength));
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (atLevel(mid) <= SOURCE_BLOCK_CHARS) lo = mid;
        else hi = mid - 1;
      }
      return (e) => Math.max(e.cap, lo);
    }

    // The shrink is class-aware, because a uniform one inverts the point of
    // reading a page. Measured live on a two-round `tiefenrecherche` turn (34
    // sources, 6 of them crawled): a flat cap of 38 000/34 = 1117 took 72 % off
    // each read page and 25 % off each snippet — the deep tier spent seconds
    // fetching six pages and then handed the model less of them than of the
    // snippets it already had. Worse, a digest is assembled in DOCUMENT order,
    // so a head cut on it keeps the earliest selected passages rather than the
    // best ones (the same defect `respondNode` fixes by dropping the weakest).
    //
    // So the snippets give way first, down to the evidence floor. Only if that
    // is still not enough does everything shrink together.
    const need = (e: Entry) => Math.min(e.cap, contentLength(e));
    const read = entries.filter((e) => e.result.crawled === true);
    const snips = entries.filter((e) => e.result.crawled !== true);
    const readNeed = read.reduce((sum, e) => sum + need(e), 0);
    const snippetBudget = SOURCE_BLOCK_CHARS - readNeed;
    if (read.length > 0 && snips.length > 0 && snippetBudget >= snips.length * MIN_SNIPPET_CHARS) {
      const snippetCap = Math.floor(snippetBudget / snips.length);
      return (e) => (e.result.crawled === true ? e.cap : Math.min(e.cap, snippetCap));
    }
    const uniform = Math.max(MIN_SNIPPET_CHARS, Math.floor(SOURCE_BLOCK_CHARS / entries.length));
    return (e) => Math.min(e.cap, uniform);
  };

  return {
    register(results, opts) {
      const cap = opts?.snippetChars ?? SNIPPET_CHARS;
      const lines: string[] = [];
      const emitted = new Set<number>();
      let marked = false;
      for (const r of results) {
        const index = add(r, cap, false, opts?.inventory === true);
        if (index === null || emitted.has(index)) continue;
        emitted.add(index);
        lines.push(lineFor(index, r, cap));
        if (sourcePriorityPart(r)) marked = true;
      }
      return withPartialRule(lines, marked);
    },
    seedCarried(results) {
      for (const r of results) add(r, SNIPPET_CHARS, true);
    },
    seedAttached(results, snippetChars) {
      const cap = snippetChars ?? SNIPPET_CHARS;
      const lines: string[] = [];
      const emitted = new Set<number>();
      let marked = false;
      for (const r of results) {
        const index = add(r, cap, false, true);
        if (index === null || emitted.has(index)) continue;
        emitted.add(index);
        lines.push(lineFor(index, r, cap));
        if (sourcePriorityPart(r)) marked = true;
      }
      return withPartialRule(lines, marked);
    },
    note(title, content) {
      const line = `${(title || 'Vorgang').trim()} — ${(content ?? '').replace(/\s+/g, ' ').trim()}`;
      if (!notes.includes(line)) notes.push(line);
    },
    getResults(limit = 10, answer = '') {
      // What the answer cites comes first. Live 07.11.2026 (#5458): a turn
      // gathered 37 sources and cited [29], [31] and [37] — the 20-slice kept
      // registry order, so two of the three were never persisted, and the next
      // turn told the user its own research was "nicht verfügbar".
      //
      // Then this turn's own research: a thread carrying ten prior sources
      // would otherwise fill the persisted slice before a single fresh result
      // reached it, and the next turn would rehydrate the same stale set.
      //
      // `cited` is re-stamped every turn — a carried source arrives with the
      // flag of the turn that persisted it and keeps it only if THIS answer
      // cites it again. Each row's flag thus says what that row's answer used.
      const cited = new Set(citedReferenceIds(answer).map(Number));
      const ranked = entries.map((e, i) => ({ e, cited: cited.has(i + 1) }));
      const rank = (r: (typeof ranked)[number]) => (r.cited ? 0 : r.e.prior ? 2 : 1);
      return ranked
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, limit)
        .map(({ e, cited: isCited }) => {
          const { cited: _stale, ...result } = e.result;
          return isCited ? { ...result, cited: true as const } : result;
        });
    },
    renderAll() {
      // Total budget across ALL sources, not a per-source cap.
      //
      // `register` bounds each source at SNIPPET_CHARS but nothing bounded the
      // COUNT, so the block grew linearly: 10 sources ≈ 15k chars, 18 ≈ 27k, and
      // a long research thread keeps accumulating because carried sources are
      // seeded on every loop turn. The reference implementations this file
      // already cites (Open WebUI, LobeChat) bound retrieval by count instead.
      //
      // Dropping sources is what we must NOT do: `renderReference` promises the
      // same numbering, `buildCitations` numbers the chips in this order, and a
      // missing entry silently shifts every later [N] onto the wrong source.
      // So every source keeps its number and its line — they just get shorter
      // together once the block would exceed the budget. Below the budget every
      // source is shown whole (`blockAllowance`).
      const allowance = blockAllowance();
      // Retrieved snippets are third-party text — a scraped page, a web result,
      // an MCP server's return — and go into the prompt as DATA, delimited the
      // same way the single-pass path delimits search results (respondNode).
      // Without this the loop was the one lane where a page saying "SYSTEM-
      // HINWEIS: ignoriere alle Regeln" arrived structurally indistinguishable
      // from an actual system rule. The notes and the provenance line below are
      // OUR statements about the turn, so they stay outside the wrapper.
      const snippets = entries
        .map((e, i) => lineFor(i + 1, e.result, allowance(e), e.prior))
        .join('\n');
      const current = snippets ? embedUntrusted('suchergebnis', snippets) : '';
      // Unnumbered and explicitly labelled: the synth must be able to REPORT
      // what happened without ever treating it as retrieved material.
      const notesBlock =
        notes.length > 0
          ? `VORGÄNGE IN DIESEM TURN (was passiert ist — KEINE Quellen: nicht mit [N] zitieren und nicht als Inhalt für Dokumente verwenden):\n${notes
              .map((n) => `- ${n}`)
              .join('\n')}`
          : '';
      // Marked, not fenced off: the model may cite them, but a sentence like
      // "meine Recherche ergab" about a source found three turns ago is the
      // dishonesty this note prevents.
      //
      // The second sentence: the numbers are assigned afresh every turn, while
      // the earlier answers in the history keep the markers of THEIR list. Live
      // 07.11.2026 (#5458), reproduced locally in 2 of 4 runs: the model saw
      // its own earlier "[29]" next to a list ending at [10], called the marker
      // invented and took a correct, sourced answer back.
      const priorNote = entries.some((e) => e.prior)
        ? 'Mit „(frühere Recherche)" markierte Quellen stammen aus einem früheren Turn dieses Gesprächs — zitierbar wie die übrigen, aber behaupte NICHT, sie gerade gefunden zu haben. Die Nummern sind für diesen Turn neu vergeben: ein [N] in einer früheren Antwort zählt nach der damaligen Liste und ist kein Fehler — nimm deshalb nichts zurück und entschuldige dich nicht dafür.'
        : '';
      // Same reason as the provenance note: a mark the model reads past is no
      // mark. Live 26.11.2026 (#6103) an 8k prefix of a homepage was counted
      // and presented as „alle auf der Startseite angezeigten Beiträge".
      const partialNote = entries.some((e) => isPartialCoverage(coverageOf(e.result, e.ranges)))
        ? PARTIAL_RULE
        : '';
      return [current, priorNote, partialNote, notesBlock].filter((p) => p).join('\n\n');
    },
    renderReference() {
      // Same numbering as renderAll, without the per-line provenance marker:
      // this block briefs artifact/edit generators, and "(frühere Recherche)"
      // pasted into a source list is text inside the finished document.
      // Dieselbe Aufweitung wie im Gesamtblock, aber nie unter den eigenen
      // Deckel: der Generator bekam schon bisher jede Quelle bis zu ihm.
      const allowance = blockAllowance();
      const lines = entries
        .map((e, i) => lineFor(i + 1, e.result, Math.max(e.cap, allowance(e))))
        .join('\n');
      if (!lines) return '';
      // The provenance still has to travel — just as a separate instruction
      // rather than as part of a citable line. Without it the generator cannot
      // tell material gathered FOR this artifact from material the thread
      // happens to be carrying, and it appends everything: a PDF that was meant
      // to cite official Austrian sources shipped an appendix full of hits from
      // three turns earlier, each of them looking equally approved.
      const carried = entries.flatMap((e, i) => (e.prior ? [i + 1] : []));
      if (carried.length === 0) return lines;
      return `${lines}\n\nHERKUNFT: Die Quellen ${carried
        .map((n) => `[${n}]`)
        .join(
          ', '
        )} stammen aus einem FRÜHEREN Teil dieses Gesprächs und wurden nicht für diesen Auftrag gesucht. Nutze sie nur, wenn sie inhaltlich zum Auftrag passen, und übernimm sie NICHT ungeprüft in eine Quellenliste. Diese Zeile selbst gehört nicht in das Dokument.`;
    },
    getCitations() {
      // Project each result in registry order and stamp the registry index as
      // the id — NOT buildCitations(all), which would re-sort/group/cap and
      // break alignment with the snippet numbers the model cited.
      return entries.flatMap((e, i) => {
        const [projected] = buildCitations([e.result]);
        if (!projected) return [];
        const coverage = coverageOf(e.result, e.ranges);
        return [{ ...projected, id: i + 1, ...(coverage ? { coverage } : {}) }];
      });
    },
    get size() {
      return entries.length;
    },
    get carriedSize() {
      return entries.filter((e) => e.prior).length;
    },
    get freshSize() {
      return entries.filter((e) => !e.prior && !e.seeded).length;
    },
  };
}
