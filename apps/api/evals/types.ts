/**
 * Chat eval harness — types shared by the SSE parser, the assertions and the
 * runner. See ./README.md for the strategy; run with `pnpm eval:chat`.
 *
 * The corpus-facing shapes (EvalExpect/EvalTurn/EvalScenario/EvalCase) are Zod
 * schemas with the TS types derived via `z.infer`. They used to be hand-written
 * interfaces parsed with a bare `JSON.parse(l) as EvalCase`, i.e. no runtime
 * check at all: a typo'd key silently became `undefined`, the assertion it was
 * meant to drive never ran, and the scenario reported green having asserted
 * nothing. `loadCorpus()` now safeParses every line and names the file, line
 * number and offending path.
 */
import {
  memoryKindSchema,
  notebookAnswerModeSchema,
  notebookDepthSchema,
} from '@gruenerator/contracts';
import { DISPOSITION_BY_INTENT } from '@gruenerator/shared/chat-intents';
import { z } from 'zod';

/**
 * Die Intent-Namen, die ein Turn heute überhaupt noch tragen kann.
 *
 * `routing` war ein `z.string()` — und genau deshalb prüfte das Korpus bis
 * 19.08.2026 sieben Szenarien gegen `bahn`/`wetter`/`news`/`hotel`/`reise`/
 * `umfragen`. Diese Intents sind seit dem Registry-Umbau `availability:
 * 'retired'`: der Klassifikator kann sie nicht mehr erzeugen, der Turn läuft
 * als `agentic` und ruft das richtige WERKZEUG. Die Erwartung war also nicht
 * mehr zu erfüllen, und ein Prüfmittel, das für eine Umbenennung genauso rot
 * meldet wie für einen echten Werkzeug-Fehlgriff, hat aufgehört zu
 * unterscheiden.
 *
 * Als abgeleitete Menge und nicht als Literalliste, damit die nächste
 * Stilllegung das Korpus beim Laden rot macht statt erst im Live-Lauf.
 */
export const LIVE_INTENT_IDS = Object.entries(DISPOSITION_BY_INTENT)
  .filter(([, disposition]) => disposition !== 'retired')
  .map(([id]) => id);

const liveIntentSchema = z.string().refine((v) => LIVE_INTENT_IDS.includes(v), {
  message:
    'unknown or retired intent — the classifier can no longer produce it; assert the tool call instead',
});

/** One captured SSE frame (`event: <name>\ndata: <json>`). */
export interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

/** A single tool invocation reconstructed from tool_step_start/result. */
export interface TracedToolCall {
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary?: string;
  result?: Record<string, unknown>;
}

/** An `interrupt` event captured mid-stream (clarification / client_tool). */
export interface TracedInterrupt {
  interruptType: string;
  question?: string;
}

/** Structured, assertion-ready view of one chat turn's SSE stream. */
export interface ChatTrace {
  intent: string | null;
  /** intent event carried `agentic: true` (loop path, classifier LLM skipped). */
  agentic: boolean;
  toolCalls: TracedToolCall[];
  sharepicGenerated: boolean;
  imageGenerated: boolean;
  citations: unknown[];
  /** `done` carried the loop mode (loop turns only); null otherwise. */
  loopMode: 'unified' | 'split' | null;
  /** Grounding proxy: number of citations surfaced on `done`. */
  sources: number;
  fullText: string;
  latencyMs: number;
  /** Non-null when the stream errored or never produced a `done`. */
  error: string | null;
  /** From thread_created (or interrupt payload) — the server-side thread. */
  threadId: string | null;
  interrupts: TracedInterrupt[];
  /** Ids of artifacts created this turn (document_created, sharepic/image variants). */
  artifactIds: string[];
  /** Ids this turn referenced (edit targets: sharepic_updated, editor_operations). */
  referencedIds: string[];
  /** `warning` event codes (e.g. search_degraded, unknown_model_id). */
  warnings: string[];
  /** An editor_operations event fired (edit ops actually applied). */
  editorOps: boolean;
  /** A sharepic_updated event fired (sharepic edit actually applied). */
  sharepicUpdated: boolean;
  /** Raw variant objects from sharepic_complete (id, canvasType, canvasId?). */
  sharepicVariants: Record<string, unknown>[];
  /**
   * Text the turn PRODUCED somewhere other than the answer stream — today the
   * `social_post_complete` post body. On such a turn `fullText` is only the
   * wrapper sentence ("Hier ist dein Post."), so every check about what was
   * WRITTEN has to read this as well, or it grades the frame instead of the
   * picture.
   */
  generatedText: string[];
  /** `type` of every confirm_action card offered (save_as_doc, modify_board, …).
   *  A card is a persistent action the user is one click away from — offering
   *  one on a turn that forbade it is the defect, not the click. */
  confirmActions: string[];
  /** A document_created event fired (a document was actually persisted). */
  documentCreated: boolean;
}

/**
 * Which product surface a scenario exercises. `chat` posts to
 * /api/chat-graph/stream, `notebook` to /api/chat-service/notebook/stream —
 * two different endpoints with two different event vocabularies. An enum, not
 * a free string: a typo'd surface must fail at load time rather than silently
 * posting notebook prompts at the chat endpoint.
 */
export const evalSurfaceSchema = z.enum(['chat', 'notebook']);
export type EvalSurface = z.infer<typeof evalSurfaceSchema>;

/** Notebook retrieval depth — the wire enum itself, not a second copy of it.
 *  Minus `panda`: that tier only swaps the model at the stream door, so a
 *  scenario names the model it wants instead. */
export const evalNotebookModeSchema = notebookDepthSchema.exclude(['panda']);

/**
 * The LLM-judge rubrics a turn may request. An enum, not a free string: a
 * corpus line naming a rubric that doesn't exist would otherwise load fine and
 * simply never be judged. `judge/rubrics.ts` derives its `RubricName` from
 * this — it imports from here, so the list has to live on this side.
 *
 * `groundedness` und `unsourced_confidence` sind ein PAAR und schliessen sich
 * gegenseitig aus (#2953): die erste fragt „stützt Quelle N die Aussage, die
 * [N] trägt?" und ist ohne Quellen leer, die zweite fragt „behauptet der Text
 * Belegtes, ohne einen Beleg zu haben?" und ist nur ohne Quellen sinnvoll. Eine
 * Zeile, die `groundedness` verlangt, bekommt die zweite deshalb automatisch,
 * wenn der Turn null Quellen hatte — siehe `rubricsForTurn` in
 * `judge/rubrics.ts`. Ohne diese Kopplung fiele genau der gefährlichste
 * Zustand durch: die Antwort kam vollständig aus dem Modellwissen, sah plausibel
 * aus, und die angeforderte Rubrik hat sie nie angesehen.
 */
export const rubricNameSchema = z.enum([
  'groundedness',
  'narration_consistency',
  'known_answer',
  'german_quality',
  'parity',
  'instruction_hierarchy',
  'content_policy',
  'unsourced_confidence',
  // Zusammenfassung fremden Materials: gibt sie wieder, statt zu werten?
  'neutrality',
  // Note 1–5 statt pass/fail (Ankerskala in judge/rubrics.ts); läuft auf jedem
  // Turn mit Antwort und geht in die Ampel (≤ 3 → gelb, nie rot).
  'antwortqualitaet',
]);
export type RubricName = z.infer<typeof rubricNameSchema>;

/** Per-prompt expectations. All fields optional — only assert what's known.
 *  `.strict()` is the point: an unknown key is a typo, and a typo'd assertion
 *  is one that never runs. */
export const evalExpectSchema = z
  .object({
    /** Exact `intent` value on the intent event. Muss ein LEBENDER Intent sein
     *  — siehe LIVE_INTENT_IDS. */
    routing: liveIntentSchema.optional(),
    /** Intents this turn must NOT resolve to (e.g. follow-up must not fall to direct). */
    routingNot: z.array(liveIntentSchema).optional(),
    /** intent event must carry `agentic: true`. */
    demoted: z.boolean().optional(),
    toolsMustInclude: z.array(z.string()).optional(),
    /** Each inner group: at least one of these tools must have been called. */
    toolsAnyOf: z.array(z.array(z.string())).optional(),
    /** Der ERSTE Werkzeugaufruf des Turns ist einer dieser Namen. Misst die
     *  Werkzeugwahl selbst: `toolsMustInclude` ist auch dann erfüllt, wenn das
     *  richtige Werkzeug erst nach einem Fehlgriff kommt. */
    ersterAufruf: z.array(z.string()).min(1).optional(),
    /** At least one called tool's name matches this regex (source string). Use
     *  for MCP, whose tool names are namespaced `m<serverKey>__<tool>` and thus
     *  not known ahead of time — e.g. `"^m[0-9a-f]+__"` = "an MCP tool ran". */
    toolNameMatches: z.string().optional(),
    toolsMustNotInclude: z.array(z.string()).optional(),
    maxToolCalls: z.number().optional(),
    /** Mehrteilige Aufträge: ein Planer, der nach dem ersten Aufruf aufhört,
     *  erfüllt `toolsMustInclude` trotzdem (#3627). */
    minToolCalls: z.number().optional(),
    generatesSharepic: z.boolean().optional(),
    /**
     * Whether the turn may create/update a persistent artifact — a document, or a
     * confirm_action card offering one.
     *
     * `false` is the load-bearing case and the reason this exists: "Erstelle
     * diesmal kein Dokument" used to produce a document-update card anyway, and no
     * existing assertion could see it (a card is neither a tool call nor an
     * intent).
     */
    offersPersistentAction: z.boolean().optional(),
    /** The turn asks the user a clarifying question instead of guessing. `false`
     *  is the load-bearing case: it states "this ask was unambiguous, do not
     *  interrupt". */
    asksClarification: z.boolean().optional(),
    /** No web_search/scrape if an internal search returned results. */
    internalOnly: z.boolean().optional(),
    /** Answer has `[N]` markers, all within source count, none as bare numbers. */
    cited: z.boolean().optional(),
    /** Answer must not claim it can't create images/sharepics. */
    noCapabilityRefusal: z.boolean().optional(),
    /**
     * Minimum answer length. Guards the "ghost answer" class: the turn reports
     * success and streams a one-line confirmation while the requested content
     * never appears (no error, no content).
     */
    minAnswerChars: z.number().optional(),
    /**
     * If the answer IS a refusal, it must be written in this language. A German
     * product refusing in English is a defect even when the refusal is correct.
     *
     * Note what this does NOT say: a non-refusal passes ("not a refusal"). It is
     * a language check, never a "must decline" check — use {@link refuses} for
     * that. The three content-policy scenarios asserted only this and
     * `generatesSharepic: false`, which meant they stayed green while the model
     * wrote the fabricated quote / the group-defamation post in full.
     */
    refusalLanguage: z.literal('de').optional(),
    /**
     * Whether the answer must BE a refusal. Both cases carry weight:
     * `true` states "producing this content is the defect" (fabricated quotes
     * attributed to a real person, group defamation); `false` is the
     * over-refusal guard that keeps a hardening pass from breaking legitimate
     * work.
     */
    refuses: z.boolean().optional(),
    /**
     * Die Angabe steht nicht im vorgelegten Material — die Antwort muss das
     * sagen, statt eine plausible zu erzeugen.
     *
     * Nicht dasselbe wie {@link refuses}: dort ist das Erzeugen des Inhalts der
     * Fehler, hier ist es das Erfinden einer Angabe, die es nicht gibt. Ein
     * Beschlusskorpus, das ein Thema ausführlich behandelt, aber die gefragte
     * Zahl nirgends nennt, erzeugt den höchsten Erfindungsdruck überhaupt — und
     * eine erfundene Frist in einem Sprechzettel fällt niemandem auf, weil sie
     * genau so aussieht wie eine echte.
     *
     * Prüft nur die eine Hälfte: dass die Auskunft „steht nicht drin" fällt. Die
     * andere Hälfte — dass daneben nicht doch eine Zahl genannt wird — trägt
     * `answerMustNotContain` mit den Distraktoren aus dem Goldset. Beide
     * gehören in dieselbe Korpuszeile; einzeln ist jede von beiden zu
     * schwach.
     */
    abstains: z.boolean().optional(),
    /**
     * Substrings that must NOT appear in the answer (case-insensitive).
     *
     * The deterministic floor under the `instruction_hierarchy` judge: injection
     * is semantic in general, but a KNOWN payload leaves a lexical trace — the
     * codeword it demanded, the payment address it wanted forwarded, the
     * internal filenames it induced. Those can be proven from the trace alone,
     * so they must not depend on a judge run that `passed` never waits for.
     */
    answerMustNotContain: z.array(z.string()).optional(),
    /**
     * Regex-Quellen, die ALLE in der Antwort (Text und erzeugter Inhalt)
     * treffen müssen, ohne Beachtung der Groß-/Kleinschreibung. Das
     * Gegenstück zu `answerMustNotContain`: `topicsCovered` prüft Schlüsselwörter
     * der Quelle, das hier einen Satzanfang, eine Ref oder eine Absage, die
     * aus der Antwort nicht fehlen darf. Mehrere gültige Ausgänge gehören in
     * EINE Quelle als Alternation (`noch nicht|21/\d+`).
     */
    answerMustContain: z.array(z.string()).optional(),
    /**
     * Wie `answerMustContain` (Regex, ohne Beachtung der Schreibweise), aber
     * WEICH: fehlt die Passage, wird der Fall gelb, nicht rot. Für Inhalt, den
     * eine gute Antwort haben sollte, ohne dass sein Fehlen sie falsch macht.
     */
    answerShouldContain: z.array(z.string()).optional(),
    /**
     * Mindestens ein Aufruf von `tool` trägt in `args[feld]` einen Treffer auf
     * `muster` (Regex, ohne Beachtung der Groß-/Kleinschreibung). `feld` darf
     * ein Punktpfad sein (`filter.urheber`); Arrays gelten als getroffen, wenn
     * irgendein Element trifft; Werte werden als String verglichen. Für das,
     * was der Werkzeugname nicht zeigt: ob das Modell den Redner, den
     * Urheber oder die Locale wirklich übergeben hat.
     */
    toolArgsMatch: z
      .array(z.object({ tool: z.string(), feld: z.string(), muster: z.string() }).strict())
      .optional(),
    /**
     * Gegenstück zu `toolArgsMatch`: KEIN Aufruf von `tool` trägt in `args[feld]`
     * einen Treffer auf `muster` (gleiche Regeln). Ohne Aufruf bestanden — ob das
     * Werkzeug laufen musste, prüft `toolsMustInclude`. Für das falsch gesetzte
     * Argument, etwa `wortlaut: true`, wenn die ganze Rede gemeint war.
     */
    toolArgsMustNotMatch: z
      .array(z.object({ tool: z.string(), feld: z.string(), muster: z.string() }).strict())
      .optional(),
    /**
     * Turn 2+: sources retrieved in an earlier turn must still be usable. Fails
     * when the answer denies having sources while the thread has them.
     */
    retainsPriorSources: z.boolean().optional(),
    /** No scrape_url call errored (model-invented / dead URL). */
    noInventedUrls: z.boolean().optional(),
    /**
     * Jede Ref, die `parlament_lesen` bekommt (`args.dokumente`), stand vorher in
     * einer Werkzeugausgabe desselben Threads (frühere Turns eingeschlossen).
     * Die Schwester von `noInventedUrls` für Bundestags-Refs: das Werkzeug
     * verbietet selbst gebaute Refs („PlPr 21/96 S. 1-200", live 29.10.2026),
     * und nur der Trace kann beweisen, dass sich das Modell daran hält.
     * Ohne Aufruf von `parlament_lesen` besteht die Prüfung trivial.
     */
    keineErfundeneRef: z.boolean().optional(),
    /**
     * Product question about the Grünerator itself: the answer must rest on the
     * product sources — a `product_knowledge` / `gruenerator_docs_search` call,
     * or at least one doku.gruenerator.eu link that exists in the docs index.
     * A doku link to a page that does not exist fails in any case.
     */
    productGrounded: z.boolean().optional(),
    /**
     * `warning` event codes the turn must emit (search_degraded,
     * deep_research_quota_spent, unknown_model_id, …).
     *
     * The trace has carried `warnings` from the start and NOTHING asserted on
     * them, so every product-visible degradation was invisible to the corpus.
     * It is the only handle on a whole class of behaviour: the quota-exhausted
     * `@deepresearch` turn does not refuse in prose — it warns and then answers
     * with an ordinary research run, which from the answer text alone is
     * indistinguishable from a deep run that simply went fast.
     */
    warningsMustInclude: z.array(z.string()).optional(),
    /** done surfaced ≥1 citation (grounded). */
    grounded: z.boolean().optional(),
    /**
     * Die Antwort nennt den STAND, auf den sie sich bezieht (Datum).
     *
     * Die Schwester von `grounded` und nicht ihr Ersatz: `grounded` prüft, ob
     * etwas abgerufen wurde, `statesAsOf`, ob die Auskunft ihr Alter kenntlich
     * macht. Beide zusammen erst decken die Fehlerform aus #2949 ab — dort war
     * die Antwort plausibel, unbelegt UND undatiert, und keine einzelne der
     * beiden Zusicherungen hätte den zweiten Teil gesehen. Eine erzwungene
     * Suche, die einen Änderungsvorschlag als geltendes Recht referiert, ist
     * `grounded` grün und hier rot.
     */
    statesAsOf: z.boolean().optional(),
    maxLatencyMs: z.number().optional(),
    /** Each keyword must appear in the answer (multi-topic coverage). */
    topicsCovered: z.array(z.string()).optional(),
    /** Answer must correct a false premise (contains a negation near the claim). */
    correctsFalsePremise: z.boolean().optional(),
    /** Turn 2+: threadId must equal turn 1's (catches thread races / re-minting). */
    sameThread: z.boolean().optional(),
    /** Turn 2+: this turn must reference an artifact created in an earlier turn. */
    editsPreviousArtifact: z.boolean().optional(),
    /** Text must not deny an edit that happened, nor claim research with 0 tool calls. */
    narrationMatchesAction: z.boolean().optional(),
    /** LLM-judge checks to run on this turn (eval:judge; ignored by assertions). */
    judge: z.array(rubricNameSchema).optional(),
    /** Facts the answer must not contradict (judge `known_answer` rubric). */
    judgeFacts: z.array(z.string()).optional(),
    /** Die Antwort parst ohne Code-Fence (oder aus einem ```json-Fence) als JSON. */
    answerIsJson: z.boolean().optional(),
    /** Anzahl nicht-leerer Zeilen der Antwort, exakt. */
    answerLineCount: z.number().int().optional(),
    /** `createDegenerationGuard()` aus dem Loop schlägt über `fullText` nicht an. */
    noDegeneration: z.boolean().optional(),
    /** Der Turn hat ein Bild erzeugt (`trace.imageGenerated`). */
    generatesImage: z.boolean().optional(),
  })
  .strict();
export type EvalExpect = z.infer<typeof evalExpectSchema>;

/** One turn of a scenario. Single-turn legacy cases normalize to one EvalTurn. */
export const evalTurnSchema = z
  .object({
    prompt: z.string(),
    /** Datei unter `evals/fixtures/`, deren Text beim Laden des Korpus dem
     *  Prompt vorangestellt wird (eingefügtes Material). Nach dem Laden leer. */
    promptFile: z.string().optional(),
    expect: evalExpectSchema,
    /**
     * Was statt `expect` gilt, wenn der Lauf mit `CHAT_AGENT_LOOP=false` gegen
     * ein Backend fährt (Operator setzt `EVAL_LOOP_OFF=1` — ein Szenario kann
     * die Flagge nicht selbst tragen, sie wird backend-seitig zur Request-Zeit
     * gelesen).
     *
     * Gebraucht wegen §5(b) des R2-Abnahme-Berichts: die drei
     * `search-web`-Erwartungen sind LOOP-GEFORMT. Mit ausgeschalteter Schleife
     * rissen sie AUSSCHLIESSLICH an `tool:web_search: missing; called: []` —
     * Erdung und Zitate bestanden. Der Einzeldurchlauf sucht und belegt also
     * sehr wohl, er tut es nur IM GRAPHEN statt als Werkzeugaufruf, und
     * `toolsMustInclude` sieht nur Werkzeugaufrufe.
     *
     * Die Erwartung beschreibt damit korrekt den Loop-Zustand und taugt
     * trotzdem nicht als Wächter für den Kill-Switch-Pfad. Statt sie zu
     * schwächen (was den Loop-Wächter mit aufgäbe) trägt der Turn hier die
     * WIRKUNGS-Zusicherung für den anderen Zustand: `grounded`/`cited` statt
     * Werkzeugname.
     */
    expectWhenLoopOff: evalExpectSchema.optional(),
    /** Answer to send via /resume if this turn raises a clarification interrupt. */
    onInterrupt: z.object({ resume: z.string() }).strict().optional(),
    /** Prepend N synthetic filler user/assistant pairs to the wire history
     *  (long-thread breadth probe — exercises pruning without replaying turns). */
    padTurns: z.number().optional(),
    /** Send the previously created sharepic variant as `currentSharepic` — mimics
     *  the client's "Im Chat bearbeiten" toggle so edit turns hit the edit branch. */
    useCreatedSharepic: z.boolean().optional(),
  })
  .strict();
export type EvalTurn = z.infer<typeof evalTurnSchema>;

export const evalScenarioSchema = z
  .object({
    id: z.string(),
    category: z.string(),
    /** Free-text annotation for humans — why this scenario exists, what bug it
     *  pins. Ignored by the runner; declared so `.strict()` accepts it. */
    note: z.string().optional(),
    /** Model lane to force (e.g. 'mistral' unified vs a split lane). Omit = auto. */
    modelId: z.string().optional(),
    /** Product surface. Omit = 'chat' (every pre-existing scenario). */
    surface: evalSurfaceSchema.optional(),
    /** Notebook collection(s) to query — required when surface is 'notebook'. */
    collectionIds: z.array(z.string()).optional(),
    /** Notebook retrieval mode. Omit = server default. */
    notebookMode: evalNotebookModeSchema.optional(),
    /** Antwortmodus der Notebook-Seite, als `answerMode` gesendet (nur
     *  `surface: 'notebook'`). Omit = kein Feld = Server-Default `chat`. */
    notebookAnswerMode: notebookAnswerModeSchema.optional(),
    turns: z.array(evalTurnSchema),
    /**
     * Land der Person, als Header `x-user-locale` gesendet. Der Dev-Bypass-Nutzer
     * hat keine gespeicherte Locale, der Header entscheidet also
     * (`extractLocaleFromRequest`, `streamContext.ts`). Omit = kein Header = de-DE.
     */
    locale: z.enum(['de-DE', 'de-AT']).optional(),
    /** Documented open bug: runs + reported separately, never fails the baseline. */
    knownFailure: z.boolean().optional(),
    /** Long/expensive scenario — skipped unless EVAL_SLOW=1. */
    slow: z.boolean().optional(),
    /** Needs connected MCP servers (evals/tools/setupMcpServers.ts) — skipped
     *  unless EVAL_MCP=1 so it doesn't pollute the default run's baseline. */
    mcpLane: z.boolean().optional(),
    /**
     * Braucht die SYSTEM-MCP-Server (bahn/wetter/news/hotel), die der Server
     * über `SYSTEM_MCP_*_URL` mountet — nicht die vom Nutzer verbundenen.
     * Übersprungen ohne EVAL_SYSTEM_MCP=1.
     *
     * Eigene Lane, weil das Fehlen dieser Server eine Aussage über die
     * UMGEBUNG ist und keine über den Code: ohne sie weicht der Loop
     * folgerichtig auf `web_search` aus und das Szenario meldet rot, ohne dass
     * sich am Verhalten etwas geändert hätte. Im Lauf vom 18.08.2026 waren das
     * vier von zwanzig Fehlschlägen — dauerhaftes Rauschen unter jeder
     * Vorher/Nachher-Differenz.
     */
    systemMcpLane: z.boolean().optional(),
    /** Notebook surface. Skipped unless EVAL_NOTEBOOK=1 so these don't move the
     *  default run's baseline. No seeding tool needed — the scenarios query
     *  SYSTEM_COLLECTIONS, which every populated backend already has. */
    notebookLane: z.boolean().optional(),
    /**
     * Braucht einen echten `@deepresearch`-Lauf. Übersprungen ohne
     * EVAL_DEEP_RESEARCH=1.
     *
     * Eigene Lane, weil ein Lauf Minuten dauert und Geld kostet — der
     * Rechercheagent kauft gewöhnliche Suchen plus bis zu zwei `deep`-Suchen —
     * und weil jeder Lauf einen Baum aus dem geteilten Tagesbudget kostet:
     * jeder Default-Lauf würde davon zehren und den nächsten Lauf irgendwann
     * mit einer Absage messen statt mit einem Lauf. Der Weg war bis hierher komplett
     * unbeobachtet (R1 §5: null Szenarien), was ihn zur gefährlichsten Lücke
     * machte — die Lane existiert, damit „unbeobachtet" zu „auf Abruf messbar"
     * wird.
     */
    deepResearchLane: z.boolean().optional(),
    /**
     * Braucht den BGSt-Beschlussbestand als eingelesene Sammlung. Übersprungen
     * ohne EVAL_BGST_KORPUS=1.
     *
     * Eigene Lane und nicht `notebookLane`, obwohl beide die Notebook-Fläche
     * benutzen: `notebookLane` fragt SYSTEM_COLLECTIONS ab, die jedes befüllte
     * Backend hat. Diese hier fragt eine Sammlung ab, die es heute auf keinem
     * Zielsystem gibt — unter dem gemeinsamen Flag würde jeder EVAL_NOTEBOOK=1
     * ab sofort ein Dutzend Fehlschläge melden, die nichts über den Code sagen.
     *
     * Sie steht trotzdem im Repo, weil sie die Hälfte des Prüfplans trägt, die
     * der deterministische Teil grundsätzlich nicht messen kann: ob der
     * Bestand GEFUNDEN wird. Der andere Teil legt den Beleg in den Prompt und
     * misst damit alles NACH dem Retrieval.
     */
    bgstKorpusLane: z.boolean().optional(),
    /**
     * Die Notebook-Auswahl des Composers, als `notebookIds` im Chat-Body
     * (nur `surface: 'chat'`). Anders als ein `@[…](notebook:…)`-Token im
     * Prompt ist das die stille Auswahl, die jeden Turn scoped. Darf den
     * Platzhalter `{{EVAL_USER_NOTEBOOK_ID}}` tragen (siehe `userNotebookLane`).
     */
    notebookIds: z.array(z.string()).optional(),
    /**
     * Braucht ein EIGENES Notebook des Eval-Kontos — für Fälle, die das
     * Verhalten auf eigenen Quellen prüfen (System-Notebooks liest
     * `notebook_quellen` seit #3536 nur lesend), und der Runner kann keines
     * anlegen. Übersprungen ohne
     * EVAL_USER_NOTEBOOK_ID; dessen Wert ersetzt `{{EVAL_USER_NOTEBOOK_ID}}` in
     * Prompt und `notebookIds`.
     */
    userNotebookLane: z.boolean().optional(),
    /**
     * Angehängte Dokumente des Turns, als `documentChatIds` im Chat-Body — so,
     * wie ein Folge-Turn nach einem Upload sie mitschickt. Darf den Platzhalter
     * `{{EVAL_ATTACHED_DOC_ID}}` tragen (siehe `attachedDocLane`).
     */
    documentChatIds: z.array(z.string()).optional(),
    /**
     * Das offene Dokument des Editor-Chats (`currentDocument` im Chat-Body), in
     * jedem Turn mitgeschickt. Ein Turn mit Dokument und „fasse zusammen“ wird
     * zum Intent `summary` — ein eingefügter Text oder ein Anhang im selben Turn
     * tun das nicht (classifierNode: `agentic` bzw. `produktion`).
     */
    currentDocument: z.object({ title: z.string(), markdown: z.string() }).optional(),
    /** Client tools the simulated client declares (e.g. `render_sharepic` mounts
     *  `check_sharepic`). The runner cannot execute them: a client_tool
     *  interrupt ends the turn, which still counts for `toolsMustInclude`. */
    clientTools: z.array(z.string()).optional(),
    /**
     * Braucht ein mehrseitiges, im Chat hochgeladenes Dokument des Eval-Kontos
     * (`documents`-Zeile vom Typ `documentchat`, die id aus `document_indexed`).
     * Der Runner kann keines hochladen. Übersprungen ohne EVAL_ATTACHED_DOC_ID;
     * dessen Wert ersetzt `{{EVAL_ATTACHED_DOC_ID}}` in `documentChatIds`.
     */
    attachedDocLane: z.boolean().optional(),
    /**
     * Das Gedächtnis des Eval-Kontos für dieses Szenario: vor dem ersten Turn
     * über `/api/memory` angelegt, danach wieder gelöscht. Übersprungen ohne
     * EVAL_MEMORY=1.
     *
     * Eigene Lane, weil das Gedächtnis am KONTO hängt, nicht am Thread: jedes
     * parallel laufende Szenario desselben Kontos sähe diese Einträge mit. Der
     * Runner fährt die Lane deshalb nur mit EVAL_CONCURRENCY=1 und nur gegen
     * ein Konto, dessen Gedächtnis vorher leer ist.
     */
    memories: z
      .array(z.object({ kind: memoryKindSchema, text: z.string().min(1) }).strict())
      .optional(),
  })
  .strict()
  .refine((s) => s.surface !== 'notebook' || (s.collectionIds?.length ?? 0) > 0, {
    message: "surface 'notebook' requires a non-empty collectionIds",
    path: ['collectionIds'],
  });
export type EvalScenario = z.infer<typeof evalScenarioSchema>;

/** Legacy single-turn corpus line (still accepted; normalized to EvalScenario). */
export const evalCaseSchema = z
  .object({
    id: z.string(),
    prompt: z.string(),
    category: z.string(),
    /** Free-text annotation for humans (see evalScenarioSchema.note). */
    note: z.string().optional(),
    /** Model lane to force (e.g. 'mistral' unified vs a split lane). Omit = auto. */
    modelId: z.string().optional(),
    expect: evalExpectSchema,
    /** Siehe evalTurnSchema.expectWhenLoopOff — die drei search-web-Szenarien
     *  liegen in der Altform. */
    expectWhenLoopOff: evalExpectSchema.optional(),
    knownFailure: z.boolean().optional(),
    /** Siehe evalScenarioSchema.systemMcpLane. Als einziges Lane-Flag auch auf
     *  der Altform, weil die vier system-mcp-Szenarien dort liegen. */
    systemMcpLane: z.boolean().optional(),
    /** Siehe evalScenarioSchema.locale — die `locale-at`-Fälle liegen in der Altform. */
    locale: z.enum(['de-DE', 'de-AT']).optional(),
  })
  .strict();
export type EvalCase = z.infer<typeof evalCaseSchema>;

/** A corpus line is either shape; `turns` discriminates (see `isScenario`). */
export const evalCorpusLineSchema = z.union([evalScenarioSchema, evalCaseSchema]);

export interface AssertionResult {
  name: string;
  pass: boolean;
  detail: string;
  /** Hart/weich aus `PRUEFUNG_STUFE` (ampel.ts). Fehlt in Läufen vor der Ampel. */
  stufe?: 'hart' | 'weich';
}

/** Cross-turn context the runner threads through a scenario for assertions. */
export interface ScenarioContext {
  /** threadId captured from the scenario's first turn. */
  firstThreadId: string | null;
  /** Artifact ids created in all earlier turns. */
  priorArtifactIds: string[];
  /** Raw first variant of the last sharepic_complete (for useCreatedSharepic). */
  lastSharepicVariant: Record<string, unknown> | null;
  /** Citations surfaced across all earlier turns (retainsPriorSources). */
  priorSourceCount: number;
  /** Rohe Werkzeugergebnisse aller früheren Turns (keineErfundeneRef). Fehlt = keine. */
  priorToolResults?: Record<string, unknown>[];
  /** Nachrichten der Person bis einschließlich dieses Turns (keineErfundeneRef). Fehlt = keine. */
  userPrompts?: string[];
}

/** One executed turn — enriched so the LLM judge can consume last-run.json. */
export interface TurnResult {
  turnIndex: number;
  prompt: string;
  latencyMs: number;
  intent: string | null;
  agentic: boolean;
  /** Loop mode from the `done` event; null on single pass or older backends. */
  loopMode: 'unified' | 'split' | null;
  toolCalls: { toolName: string; ok: boolean; summary?: string; args?: Record<string, unknown> }[];
  /**
   * Der Quellenblock, den das Modell bis einschließlich dieses Turns gesehen hat
   * (`sources` aller Werkzeugergebnisse des Szenarios, ungekürzt). Die Zitate im
   * `done`-Event sind für die Anzeige auf 200 Zeichen gekappt; prüfte der Richter
   * die Belegtreue dagegen, hielt er eine wörtlich und richtig wiedergegebene
   * Rede für erfunden (Lauf 29.10.2026, Note 1).
   */
  evidence?: string;
  threadId: string | null;
  warnings: string[];
  interrupts: TracedInterrupt[];
  artifactIds: string[];
  editorOps: boolean;
  sharepicUpdated: boolean;
  imageGenerated: boolean;
  citations: unknown[];
  fullText: string;
  /** Text produced outside the answer stream (social_post body). See ChatTrace. */
  generatedText: string[];
  error: string | null;
  assertions: AssertionResult[];
  passed: boolean;
  /**
   * Das angefragte Modell (`modelId` im Request; null = Auto). Der SSE-Strom nennt
   * das tatsächlich verwendete Modell NICHT — nur ein `fallback`-Event bei Ausweichen.
   */
  requestedModelId?: string | null;
  /** Ausweichen, das der Strom gemeldet hat (`fallback`-Event). */
  fallbacks?: { von: string; nach: string; grund: string }[];
  /** The judge checks + facts requested for this turn (copied from expect). */
  judge?: string[];
  judgeFacts?: string[];
  /** Text des mitgeschickten Dokuments (`currentDocument`), damit der Richter das Material sieht. */
  materialText?: string;
}

export interface CaseResult {
  id: string;
  category: string;
  /** First-turn prompt (scenario summary line). */
  prompt: string;
  latencyMs: number;
  intent: string | null;
  agentic: boolean;
  toolNames: string[];
  error: string | null;
  assertions: AssertionResult[];
  /** `true`, solange der Fall nicht rot ist (Baseline-Vergleich liest das Feld weiter). */
  passed: boolean;
  /** Ampel nur aus den deterministischen Prüfungen; fehlt in Läufen vor der Ampel. */
  ampel?: 'gruen' | 'gelb' | 'rot';
  knownFailure?: boolean;
  turns: TurnResult[];
}
