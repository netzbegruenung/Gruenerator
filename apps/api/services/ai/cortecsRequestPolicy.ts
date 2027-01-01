/**
 * Was jede Cortecs-Anfrage mitführen muss — und was danach nachgeprüft wird.
 *
 * Cortecs ist ein Router: es vermittelt an Unteranbieter ("Upstream Inference
 * Providers" in seiner Auftragsverarbeitungsvereinbarung, Stand 11.08.2026).
 * Dieser Wrapper trägt zwei Dinge, die beide load-bearing sind.
 *
 * ── 1. DER DENK-PIN ───────────────────────────────────────────────────────
 *
 * Gemma 4 26B-A4B denkt von Haus aus, legt die Gedanken in ein Feld, das das
 * Chat-Completions-Schema des AI SDK nicht liest, und rechnet sie trotzdem
 * gegen `max_tokens`. Ohne Pin kommt bei knappem Budget LEERER Inhalt zurück,
 * und eine leere Antwort ist für die Fassade kein Fehler — sie startet die
 * ganze Fallback-Kette. Gemessen 21.08.2026 über Cortecs, `max_tokens: 120`:
 *
 *   ohne Parameter          → content LEER, 550 Zeichen Denken, finish=length
 *   reasoning_effort=low    → content LEER, 521 Zeichen Denken, finish=length
 *   reasoning_effort=none   → content 477 Zeichen, kein Denken, finish=stop
 *
 * WARUM EINE WHITELIST. Der frühere direkte Scaleway-Wrapper pinnte
 * bedingungslos, mit der ausdrücklichen Begründung, Scaleway sei "not a fan-out
 * over many backends, so there is no lane here that might reject the enum
 * value". Cortecs IST ein Fan-out, und genau dieses Risiko ist eingetreten:
 * `gemma-4-31b-it` (Unteranbieter infercom) weist `none` mit HTTP 400 ab —
 * "value must be one of 'low', 'medium', 'high'". Ein bedingungsloser Pin
 * machte damit jedes künftig ergänzte Cortecs-Modell zum harten Fehler statt
 * zum teuren Erfolg. Whitelist und nicht Sperrliste, weil ein unbekanntes
 * Modell ohne Pin höchstens denkt, mit Pin aber bricht.
 *
 * ── 2. DIE SOUVERÄNITÄTS-WEISUNG, UND WARUM SIE NACHGEPRÜFT WIRD ──────────
 *
 * Wir nutzen ausschliesslich Unteranbieter mit Zero Data Retention, die in der
 * EU/im EWR sitzen UND dort reguliert sind. Die DPA-Tabelle listet drei, auf
 * die das nicht zutrifft — Microsoft Ireland (ZDR: NEIN), Google Cloud EMEA
 * und AWS EMEA (beide ZDR, aber Drittlandtransfer über das EU-US Data Privacy
 * Framework). Die übrigen elf erfüllen beides.
 *
 * Das ist keine blosse Einstellung, sondern die vertragliche Weisung: nach
 * Ziffer 2.11 der DPA gilt die Routing-Konfiguration als dokumentierte
 * Weisung, und wer "full availability of providers" stehen lässt, autorisiert
 * neue Unterauftragnehmer AUTOMATISCH, sobald Cortecs sie aufnimmt. Eine
 * eingeschränkte Auswahl dreht das um: neue Unterauftragnehmer werden erst
 * nach ausdrücklicher Freigabe eingesetzt.
 *
 * DER FILTER ALLEIN TRÄGT NICHT. Gemessen am 21.08.2026:
 *
 *   allowed_providers: ['mistral']   auf einem Modell, das dort nicht liegt
 *                                    → HTTP 404, korrekt geblockt
 *   allowed_providers: ['__keiner__'] → läuft DURCH, Filter still ignoriert
 *   allowed_providers: ['aki']       → antwortet, Header sagt `scaleway`
 *
 * Ein unbekannter Name hebt den Filter also auf, statt zu sperren — fail-open.
 * Ein Tippfehler, ein umbenannter Anbieter oder ein Feldname, den Cortecs
 * künftig anders liest, schaltet den Schutz lautlos ab. Deshalb prüft dieser
 * Wrapper die ANTWORT: `x-cortecs-provider` nennt, wer tatsächlich gerechnet
 * hat, und ein Name ausserhalb der Positivliste wird als Fehler protokolliert.
 *
 * Was die Prüfung NICHT kann: die Übermittlung rückgängig machen. Sie ist
 * Entdeckung, nicht Verhinderung — der einzige Punkt, an dem sich das
 * Fail-open von aussen überhaupt bemerken lässt.
 */

import { createLogger } from '../../utils/logger.js';

import { contentAsToolCall, forcedToolAsJsonSchema } from './forcedToolJsonSchema.js';

const log = createLogger('cortecsRequestPolicy');

/**
 * Cortecs-Modelle, für die `reasoning_effort: 'none'` gemessen funktioniert.
 *
 * STAND 21.08.2026: keine aktive Lane fährt dieses Modell mehr über Cortecs —
 * die ID ist dort unbedienbar geworden, und die Lanes sind auf `gemma-4-31b-it`
 * bzw. GreenPT ausgewichen. Der Eintrag bleibt trotzdem stehen: er ist die
 * gemessene Aussage über dieses Modell, und wenn Cortecs den Endpunkt
 * zurückbringt, muss der Pin sofort wieder greifen. Ohne ihn kommt bei knappem
 * Budget leerer Inhalt.
 *
 * `gemma-4-31b-it` braucht keinen Pin: es denkt ohne Vorgabe nicht. Den
 * Schalter (`enable_thinking`) setzt nur der Denk-Strom, Messreihe in
 * openAiReasoningStream.ts.
 */
const REASONING_OFF_MODELS: ReadonlySet<string> = new Set([
  'gemma-4-26b-a4b-it',
  'kolibri-1',
  // Denkt ungefragt; `none` nimmt Nebius an (22.12.2026: 0 Denk-Tokens, 0,5 s
  // statt 1,0 s). Denken: Denk-Strom oder `EXPLICIT_EFFORT_MODELS`.
  'inkling-2-small',
]);

/**
 * Hier bleibt eine ausdrücklich gesetzte Stufe stehen („Gründlich“ im
 * Werkzeug-Loop). Gemessen 23.12.2026 mit Werkzeugen: `medium` → 2/2 richtige
 * Aufrufe, 105 und 175 Zeichen Denken, 1,3 bis 1,5 s; `none` → kein Denken.
 */
const EXPLICIT_EFFORT_MODELS: ReadonlySet<string> = new Set(['inkling-2-small']);

/**
 * Cortecs-Modelle, deren Unteranbieter `response_format: {type:'json_object'}`
 * mit HTTP 400 ablehnt. `kolibri-1` (aki), gemessen 28.10.2026: „Only
 * json_schema, regex, grammar, choice are allowed". Ohne das Feld geht ein
 * erzwungener Werkzeugaufruf durch; mit ihm scheitert JEDER `aiObject`-Aufruf
 * mit `json: true` und läuft still die Ausweichkette hinunter. `kolibri-1`
 * steht aus demselben Grund oben: ohne `none` landet die Antwort in
 * `reasoning_content` und `content` bleibt leer.
 */
const JSON_OBJECT_REJECTED_MODELS: ReadonlySet<string> = new Set(['kolibri-1']);

/**
 * Cortecs-Modelle, die `tool_choice: 'required'` nicht einhalten. `kolibri-1`,
 * gemessen 28.10.2026 (mit `reasoning_effort: 'none'`): 3 von 6 Läufen
 * Fliesstext statt Aufruf; `response_format: json_schema` traf 6 von 6.
 * Umbau: `forcedToolJsonSchema.ts`.
 */
const FORCED_TOOL_AS_JSON_SCHEMA_MODELS: ReadonlySet<string> = new Set(['kolibri-1']);

/**
 * Cortecs-Modelle, deren Unteranbieter je Zeichenkette nur EINE Art von Grenze
 * annimmt. Nebius (xgrammar) antwortet sonst mit HTTP 400 auf die GANZE
 * Anfrage: „constraints pattern, minLength/maxLength cannot be enforced
 * together“, ebenso `format` mit `pattern` und `format` mit Länge (gemessen
 * 22.12.2026). Im Katalog trifft das z. B. `site_bearbeiten.contact_email`.
 */
const SINGLE_STRING_CONSTRAINT_MODELS: ReadonlySet<string> = new Set(['inkling-2-small']);

/** Felder, unter denen Daten stehen und kein Schema. */
const SCHEMA_DATA_KEYS: ReadonlySet<string> = new Set(['enum', 'const', 'default', 'examples']);

/**
 * Lässt je Knoten nur eine Grenze stehen: `format` vor `pattern` vor Länge. Die
 * gestrichenen prüft weiter das Zod-Schema des Werkzeugs beim Aufruf.
 *
 * Die Typprüfung ist nötig: unter `properties` sind `format` und `pattern`
 * Feldnamen mit einem Schema dahinter, keine Grenzen.
 */
function keepOneStringConstraint(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(keepOneStringConstraint);
    return;
  }
  if (typeof node !== 'object' || node === null) return;
  const schema = node as Record<string, unknown>;
  const hasFormat = typeof schema.format === 'string';
  const hasPattern = typeof schema.pattern === 'string';
  if (hasFormat && hasPattern) delete schema.pattern;
  if (hasFormat || hasPattern) {
    if (typeof schema.minLength === 'number') delete schema.minLength;
    if (typeof schema.maxLength === 'number') delete schema.maxLength;
  }
  for (const [key, value] of Object.entries(schema)) {
    if (!SCHEMA_DATA_KEYS.has(key)) keepOneStringConstraint(value);
  }
}

/**
 * Die Unterauftragnehmer, die Zero Data Retention führen UND in der EU/im EWR
 * ansässig und reguliert sind — nach der DPA-Tabelle vom 11.08.2026.
 *
 * Bewusst NICHT enthalten: `microsoft` (ZDR: nein), `google` und `amazon`
 * (Drittlandtransfer über das EU-US Data Privacy Framework).
 *
 * Die Kurznamen sind Cortecs' interne Kennungen, nicht die Firmennamen der
 * DPA. Belegt sind bislang `scaleway`, `mistral`, `infercom`, `ovh`, `nebius` (aus
 * Antwort-Headern) und `aki` (aus einer 404-Fehlermeldung); der Rest ist aus
 * dem Firmennamen abgeleitet. Ein daneben geratener Name ist für die ANFRAGE
 * folgenlos (Cortecs ignoriert ihn), für die PRÜFUNG aber nicht: taucht er im
 * Header auf, ohne hier zu stehen, schlägt sie an. Genau so herum ist es
 * richtig — die Prüfung soll bei Unbekanntem laut werden, nicht schweigen.
 */
export const SOVEREIGN_ZDR_PROVIDERS: readonly string[] = [
  'aki',
  'scaleway',
  'nebius',
  'mistral',
  'ovh',
  'stackit',
  'ionos',
  'inceptron',
  'tensorx',
  'infercom',
  'berget',
];

const ALLOWED = new Set(SOVEREIGN_ZDR_PROVIDERS);

/** Der Header, in dem Cortecs den tatsächlich eingesetzten Unterauftragnehmer
 *  nennt. Gemessen 21.08.2026 bei JEDER erfolgreichen Antwort, gestreamt wie
 *  ungestreamt (beim Streaming vor dem ersten `data:`-Chunk); NICHT bei
 *  Fehlerantworten. Das Body-Feld `provider`, das Cortecs' OpenAPI-Schema
 *  zusagt, gibt es nicht — die Antwort trägt nur
 *  `id, created, model, object, choices, usage`. */
export const CORTECS_UPSTREAM_HEADER = 'x-cortecs-provider';

/** Der Header mit dem Modell, das tatsächlich gerechnet hat. Er weicht vom
 *  angefragten ab, wenn der Router still tauscht — am 07.10.2026 gemessen:
 *  `gemma-4-31b-it` mit über ~215k Tokens kam als `gemma-4-26b-a4b-it` bei
 *  `scaleway` zurück, HTTP 200, die Nadel am Anfang des Prompts fehlte. */
export const CORTECS_MODEL_HEADER = 'x-cortecs-model';

/**
 * WANN er kommt — und warum das die Fehlersuche begrenzt.
 *
 * Hier stand bis zum 01.09.2026 „beim Streaming vor dem ersten `data:`-Chunk",
 * was als „vorher, also auch ohne Antwort verfügbar" gelesen werden kann. So
 * ist es nicht. Gemessen am 01.09.2026 gegen `gemma-4-31b-it`, gestreamt, bei
 * 200 / 16 000 / 64 000 Eingabe-Tokens (Prefill 0,4 s / 1,8 s / 6,1 s):
 *
 *   Header @13201 ms   erstes Token @13202 ms   Vorlauf 1 ms
 *   Header @ 1751 ms   erstes Token @ 1751 ms   Vorlauf 0 ms
 *   Header @ 6091 ms   erstes Token @ 6091 ms   Vorlauf 0 ms
 *
 * Cortecs hält die Antwort-Header also zurück, bis der Upstream tatsächlich
 * etwas produziert — auch über sechs Sekunden Prefill hinweg. Für die
 * Buchhaltung genügt das (sie läuft ohnehin nur bei einer Antwort). Für die
 * Fehlersuche heisst es: **bei einem First-Token-Timeout gibt es keinen
 * Header.** Welcher der beiden Unterauftragnehmer stillstand, ist aus einem
 * gescheiterten Zug nicht rekonstruierbar, und kein Logging ändert daran
 * etwas; wer es wissen muss, misst mit `allowed_providers: ['infercom']` bzw.
 * `['berget']` gegen den Endpunkt.
 */

/**
 * Wer eine Cortecs-Anfrage tatsächlich bedient hat, für die Nutzungserfassung.
 *
 * Die Buchhaltung führt den UPSTREAM, nicht den Lane-Namen. Bei einem Router ist das kein Detail: die
 * CO₂-Koeffizienten in services/usage/energyFootprint.ts hängen am STANDORT,
 * und zwischen Scaleway (Frankreich, 24 g/kWh) und einem deutschen
 * Unterauftragnehmer (363) liegt Faktor 15. Solange die Lane `cortecs`
 * schriebe, wäre dieser Unterschied unsichtbar, obwohl er bei jeder Anfrage
 * gemessen vorliegt.
 *
 * Fällt auf den Lane-Namen zurück, wenn kein Header kam — dann ist `cortecs`
 * die ehrlichere Auskunft als ein geratener Standort.
 */
export function resolveCortecsUpstream(headers: unknown): string | null {
  const value = readHeader(headers, CORTECS_UPSTREAM_HEADER);
  return value === null || value.length === 0 ? null : value;
}

/** Header aus dem, was der Provider durchreicht: ein `Headers`-Objekt oder das
 *  einfache Record, das das AI SDK aus einer Antwort baut. */
function readHeader(headers: unknown, name: string): string | null {
  if (headers instanceof Headers) return headers.get(name);
  if (typeof headers === 'object' && headers !== null) {
    const record = headers as Record<string, unknown>;
    const hit = record[name] ?? record[name.toLowerCase()];
    return typeof hit === 'string' ? hit : null;
  }
  return null;
}

export const cortecsFetchWithPolicy: typeof fetch = async (input, init) => {
  let request = init;
  let requestedModel: string | null = null;
  let forcedTool: string | null = null;
  if (init?.body && typeof init.body === 'string') {
    try {
      const parsed = JSON.parse(init.body) as Record<string, unknown>;
      // Chat-Anfragen tragen `messages`, Embeddings-Anfragen `input` — die
      // Weisung gilt für beide, und zwar nach Vorhandensein des Felds, nicht
      // nach Wahrheitswert: `input: ''` ist eine Anfrage, die hinausgeht.
      // Der Denk-Pin bleibt eine Chat-Angelegenheit.
      const isChat = 'messages' in parsed;
      if (typeof parsed.model === 'string' && (isChat || 'input' in parsed)) {
        requestedModel = parsed.model;
        const keepsEffort =
          parsed.reasoning_effort != null && EXPLICIT_EFFORT_MODELS.has(parsed.model);
        if (isChat && REASONING_OFF_MODELS.has(parsed.model) && !keepsEffort) {
          parsed.reasoning_effort = 'none';
        }
        if (
          isChat &&
          JSON_OBJECT_REJECTED_MODELS.has(parsed.model) &&
          (parsed.response_format as { type?: unknown } | undefined)?.type === 'json_object'
        ) {
          delete parsed.response_format;
        }
        if (isChat) forcedTool = forcedToolAsJsonSchema(parsed, FORCED_TOOL_AS_JSON_SCHEMA_MODELS);
        if (isChat && SINGLE_STRING_CONSTRAINT_MODELS.has(parsed.model)) {
          keepOneStringConstraint(parsed.tools);
          keepOneStringConstraint(parsed.response_format);
        }
        // Die dokumentierte Weisung nach DPA 2.11. `eu_native` und
        // `allow_zero_data_retention` sind Cortecs' eigene Filter, die
        // Positivliste ist die engere Aussage darüber.
        parsed.eu_native = true;
        parsed.allow_zero_data_retention = true;
        parsed.allowed_providers = SOVEREIGN_ZDR_PROVIDERS;
        request = { ...init, body: JSON.stringify(parsed) };
      }
    } catch {
      // Kein JSON-Body (z. B. multipart) — unverändert durchreichen.
    }
  }

  const response = await fetch(input, request);
  assertSovereignUpstream(response, requestedModel);
  if (forcedTool && response.ok) return contentAsToolCall(response, forcedTool);
  return response;
};

/**
 * Prüft im Nachhinein, wer geantwortet hat.
 *
 * Kein Wurf und kein Verwerfen der Antwort: die Übermittlung hat zu diesem
 * Zeitpunkt stattgefunden, eine kaputte Lane macht sie nicht ungeschehen. Was
 * hier zählt, ist dass es AUFFÄLLT — ein stiller Fail-open-Filter ist sonst
 * von aussen nicht von einem wirksamen zu unterscheiden.
 */
export function assertSovereignUpstream(
  response: Response,
  requestedModel: string | null = null
): void {
  const served = response.headers.get(CORTECS_MODEL_HEADER);
  if (requestedModel && served && served !== requestedModel) {
    log.error(
      `Cortecs hat "${requestedModel}" angefragt bekommen und "${served}" rechnen lassen — ` +
        `der Router tauscht das Modell still, siehe GEMMA_31B_ON_CORTECS in gemmaHosts.ts.`
    );
  }
  const upstream = response.headers.get(CORTECS_UPSTREAM_HEADER);
  if (!upstream) {
    // Nur bei einer erfolgreichen Antwort aussagekräftig — Fehlerantworten
    // (401 bei leerem Guthaben, 400 bei abgelehntem Parameter) tragen den
    // Header nicht, und dafür gibt es nichts zu melden.
    if (response.ok) {
      log.warn('Antwort ohne x-cortecs-provider — der Unterauftragnehmer ist unbekannt');
    }
    return;
  }
  if (!ALLOWED.has(upstream)) {
    log.error(
      `Cortecs hat an "${upstream}" vermittelt — dieser Unterauftragnehmer steht NICHT auf der ` +
        `Positivliste (Zero Data Retention + EU-Ansässigkeit). Der allowed_providers-Filter ist ` +
        `fail-open; siehe cortecsRequestPolicy.ts.`
    );
  }
}
