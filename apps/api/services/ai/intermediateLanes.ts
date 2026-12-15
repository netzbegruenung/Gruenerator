/**
 * Wer macht die kleine Arbeit — die, die keine Antwort schreibt.
 *
 * `INTERMEDIATE_MODEL` war EIN Paar (mistral-small-4-119b), aus dem 36
 * Stellen ihr Modell zogen: Thread-Titel neben `computeNode`, Auto-Tags neben
 * dem Klassifikator. Gemessen an echten Nutzungsdaten ist das die grösste Lane
 * im System (289 von 502 Anfragen, 65 % aller Tokens in 90 Tagen), und sie
 * bekam durchgehend dasselbe Modell — auch für eine dreiwörtige Überschrift.
 *
 * Diese Registry ersetzt das eine Paar durch drei benannte Stufen. Jeder
 * Konsument deklariert, wie schwer seine Aufgabe ist; die Stufe entscheidet
 * Provider und Modell.
 *
 * ── Die Stufen, Stand 29.08.2026 ──
 *
 *   trivial   greenpt/mistral-small-3.2-24b  Hintergrund, kein Zeitbudget
 *   standard  greenpt/mistral-small-3.2-24b  heisser Pfad, 900–2500 ms Sperren
 *   heavy     melious/gemma-4-31b:balanced   Qualitätslatte, lange Prosa (bis 28.10.2026 cortecs)
 *   pruefung  melious/gemma-4-31b:balanced   prüft, was ein Modell schrieb (bis 28.10.2026 cortecs)
 *   compute   mistral-medium-2604 → Paris    einzige Stufe, wo ein Fehler eine
 *                                            falsche ZAHL ist
 *
 * ── Warum die kleinen Stufen auf GreenPT/Cortecs liegen ──
 *
 * `trivial` und `standard` liefen bis zum 29.08.2026 auf
 * `mistral-small-4-119b` bei einem Einzelanbieter, und die Messreihe von
 * 31.07.2026 weiter unten trug diese Wahl: 95,6 % gegen 96,7 %, aber
 * 185/359 ms gegen 761/1760 ms, und die Stufe `standard` hat Sperren ab 900 ms.
 *
 * Was die Messreihe nicht messen konnte, ist die Ausfallart, die dann eintrat:
 * an diesem Tag wies der Anbieter mit HTTP 402 (`trial_expired`) ab — ein
 * KONTO-Limit, kein Modellproblem. Ein zu langsames Modell liefert eine
 * schlechtere Antwort; ein abgewiesenes Konto liefert keine. Der Anbieter ist
 * seit dem 30.09.2026 ganz aus dem Produkt genommen.
 *
 * Der Latenz-Einwand ist damit NICHT erledigt, sondern verschoben, und das
 * gehört hierhin: gemessen am 29.08.2026 gegen die lebenden Endpunkte, ruhig
 * und nacheinander, `max_tokens: 16`, beide mit korrekter Antwort in 2 Tokens —
 * GreenPT 389/427/458/550/557 ms, Cortecs 338/404/463 ms. Beide liegen damit
 * unter der 900-ms-Sperre von `editTargetResolver`. Das widerlegt den Befund
 * von 31.07. NICHT: der betraf 10 GLEICHZEITIGE Anfragen (5 von 30 über
 * 1500 ms), und diese Probe war sequenziell. Wer die Aufrufer-Sperren reissen
 * sieht, misst genau das nach, bevor er an der Kette dreht.
 *
 * ── Warum überhaupt: Energie ──
 *
 * Energie und CO₂ pro Anfrage hängen an Modellgrösse UND Standort;
 * Koeffizienten in `services/usage/energyFootprint.ts`. Der Standortunterschied
 * allein ist gross: Italien 270 g/kWh × PUE 1,20 gegen Scaleway/GreenPT
 * (Paris) 24 g/kWh × PUE 1,25 — Faktor 10,8. Das macht GreenPT zum
 * naheliegenden Ziel für die Stufen, die keine Antwort schreiben.
 *
 * Nebenbefund, der bleibt: `mistral-small-4-119b` FEHLT in der
 * Koeffiziententabelle, weil GreenPT kein Äquivalent serviert. Die grösste Lane
 * im System ist damit die einzige, deren Fussabdruck wir nicht beziffern können
 * — sie zählt in der Nutzungs-Übersicht als „nicht abgedeckt".
 *
 * ── Gemessen am 31.07.2026, und was dabei herauskam ──
 *
 * Prüfmittel: die ECHTEN Auflöser-Prompts (`docsIntentTiebreak`,
 * `sourceScopeResolver`, `generationResolver`), 30 gelabelte Fälle aus ihren
 * eigenen dokumentierten Fallen, 3 Wiederholungen.
 *
 *   Modell                                  Treffer    schwankend   p50/p90 Latenz
 *   mistral-small-4-119b (damals)           95,6 %     1 von 30     185 / 359 ms
 *   greenpt/mistral-small-3.2-24b           96,7 %     0 von 30     761 / 1760 ms
 *   greenpt/gpt-oss-120b                     0,0 %     —            (unbrauchbar)
 *
 * 1. **gpt-oss-120b ist strukturell ungeeignet**, nicht bloss schlechter. Es ist
 *    ein Reasoning-Modell: die Denk-Tokens zählen gegen `max_tokens`, und die
 *    Auflöser rufen mit `max_tokens: 16` auf. Ergebnis in ALLEN 90 Läufen:
 *    `content: null`, `finish_reason: "length"`, die Antwort steckt unerreichbar
 *    im `reasoning`-Feld. Erst ab `max_tokens: 128` erscheint ein Wort — und
 *    kostet dann **109 Ausgabe-Tokens für eine einwortige Antwort**, wo das
 *    24b-Modell 2 braucht. Bei 0,811 mWh/Token frisst das den Standortvorteil
 *    vollständig auf (~65× mehr Energie pro Aufruf als das 24b).
 *    `reasoning_effort: "low"` wird angenommen und ignoriert, `"none"`
 *    abgelehnt. Schlimmer noch: leerer `content` ist für die Fassade KEIN
 *    Fehler, sondern löst die volle Fallback-Kette aus — jeder Auflöser-Aufruf
 *    zahlte also GreenPT-Roundtrip PLUS Kette und risse jedes Zeitbudget.
 *    Dieselbe Falle steht schon zweimal im Repo: `services/mem0/config.ts`
 *    (gpt-oss:120b „emitted chain-of-thought preamble and routinely failed the
 *    JSON parse") und der inzwischen entfernte direkte Scaleway-Pfad.
 *
 * 2. **mistral-small-3.2-24b ist qualitativ gut genug** (leicht besser und
 *    stabiler als heute), scheitert aber am Zeitbudget: unter 10 gleichzeitigen
 *    Anfragen lagen 5 von 30 Antworten über 1500 ms, bei Small 4 0 von 30. Die
 *    Auflöser haben harte Budgets von 900–1500 ms; ein Überschreiten liefert
 *    `null`, der Turn fällt auf Tier 4 durch und zahlt den 27k-Zeichen-Prompt —
 *    genau das, was die Dispositions-Serie (#2272–#2279) von 18,1 % auf 3,0 %
 *    gedrückt hat. Für die Hintergrund-Stufe (`trivial`) wäre es tragbar; das
 *    ist der nächste sinnvolle Schritt, aber eine eigene Änderung mit eigener
 *    Messung.
 *
 * ── Ausfallsicherheit, und warum sie nicht überall gleich ist ──
 *
 * Zwei Konsumententypen, die man beim nächsten Verschieben nicht verwechseln
 * darf:
 *   - über `aiText`/`aiObject`/`aiTools` → die Fallback-Kette
 *     (`cortecs` → `melious` → `mistral`, `GENERIC_FALLBACK` in lanes.ts) fängt Ausfall UND
 *     leere Antwort ab. GreenPT steht NICHT in der Kette, wäre also selbst
 *     abgesichert, ohne je als Auffangnetz zu dienen.
 *   - über `getIntermediateModel()` + direktes `generateText`/`generateObject`
 *     → seit dem 29.08.2026 die `fallback`-Kette DIESER Datei, gelegt von
 *     `services/ai/fallbackModel.ts` um das zurückgegebene Modell. Bis dahin
 *     stand hier „KEINE Fallback-Kette, es zählt nur der `try`/`catch` des
 *     Aufrufers" — und genau so verlor `ThreadTag` an jenem Tag seine Antwort,
 *     als der damalige Anbieter mit HTTP 402 (`trial_expired`) abwies.
 *
 * F1 (CLAUDE.md): Stufennamen und Modell-IDs sind interne IDs und werden nicht
 * umbenannt.
 */

import {
  GEMMA_31B_ALTERNATE,
  GEMMA_31B_ON_MELIOUS_ECO,
  GEMMA_31B_ON_MELIOUS_SPEED,
  GEMMA_31B_PRIMARY,
} from './gemmaHosts.js';
import { currentRestrictLarge4, isLarge4Target } from './modelCostPolicy.js';

import type { ProviderName } from './providers.js';

export interface LaneTarget {
  readonly provider: ProviderName;
  readonly model: string;
}

export interface IntermediateLaneConfig extends LaneTarget {
  /**
   * Wer einspringt, wenn der Primär zu lange braucht — NICHT wenn er ausfällt,
   * dafür ist `fallback` da. Der Aufrufer bestimmt, ab wann „zu lange" gilt,
   * und schaltet den Sibling dann PARALLEL dazu (siehe `runStep` in
   * routes/chat/services/agentPipeline.ts).
   *
   * Warum das hier steht und nicht beim Aufrufer: welches Modell für dieselbe
   * Aufgabe taugt, ist eine Messfrage, und die Messungen stehen in dieser Datei.
   */
  readonly hedge?: LaneTarget;
  /**
   * Wer übernimmt, wenn der Primär FEHLSCHLÄGT — der Reihe nach, nacheinander.
   *
   * PFLICHTFELD, und das ist der ganze Punkt: bis zum 29.08.2026 hatten diese
   * Stufen gar keine Kette. Der Kommentar zur Ausfallsicherheit oben sagte es
   * schon — wer sein Modell über `getIntermediateModel()` holt und direkt
   * `generateText` ruft, umgeht die Fassade und damit deren Fallback-Kette.
   * An diesem Tag antwortete der damalige Primär mit HTTP 402 (`trial_expired`), und die
   * Auto-Verschlagwortung (`trivial`) gab still auf. Ein optionales Feld hätte
   * dieselbe Lücke gelassen, nur später; deshalb muss jede Stufe eine Kette
   * nennen, und ein Wächter in `__tests__/intermediateFallback.vitest.ts`
   * besteht darauf.
   *
   * Zwei Regeln, beide aus Messungen in dieser Datei:
   *
   * 1. **Jede Stufe ein anderer Vertragspartner.** Derselbe Grund wie beim
   *    Hedge: ein Anbietereinbruch nimmt sonst die ganze Kette. Der Vorfall vom
   *    29.08. war ein KONTO-Problem (Tageslimit), kein Modellproblem — ein
   *    zweites Modell beim selben Anbieter hätte denselben 402 bekommen.
   * 2. **Kein Reasoning-Modell in einer Stufe mit kleinem Ausgabebudget.**
   *    `trivial` und `standard` rufen mit `maxOutputTokens` 16–40 auf. Bei
   *    einem Reasoning-Modell zählen die Denk-Tokens dagegen, `content` kommt
   *    leer zurück (Messreihe im Kopf dieser Datei, gpt-oss-120b: 0 von 90
   *    Läufen brauchbar). `litellm/verdigado-pro` ist deshalb dort KEIN
   *    Auffangnetz, sondern eine zweite Art zu scheitern — es steht bewusst
   *    nicht in diesen beiden Ketten.
   */
  readonly fallback: readonly LaneTarget[];
}

/**
 * Der Primär der kleinen Stufen: Gemma 4 31B auf Melious `:speed` (infercom/DE),
 * ohne Denken (`meliousFetch` setzt `reasoning_effort: 'none'`).
 *
 * Bis 19.11.2026 stand hier `greenpt/mistral-small-3.2-24b`. Gemessen an dem
 * Tag, kurzer Auswahl-Prompt (Ziel-Erkennung, `max_tokens: 20`), je 8 Läufe,
 * alle mit richtiger Antwort:
 *
 *   greenpt/mistral-small-3.2-24b   Median 8.415 ms, max 9.425
 *   melious/gemma-4-31b:balanced    Median 2.987 ms, max 8.087
 *   melious/gemma-4-31b:speed       Median 1.222 ms, max 3.992
 *
 * Mit GreenPT riss also praktisch jede Sperre der Stufe `standard` (900–2.500 ms,
 * Liste dort). `:speed` statt `:balanced`, weil `:balanced` stark streut (wie
 * schon bei `bundestag_read`, #5582). Die Sperren selbst sind damit nicht neu
 * vermessen; die 900 ms von `editTargetResolver` liegen unter dem Median.
 */
const MELIOUS_GEMMA_4_SPEED = {
  provider: 'melious',
  model: GEMMA_31B_ON_MELIOUS_SPEED.model,
} as const;

/**
 * Der Primär von `trivial`: dieselben Gewichte über Melious `:eco` — die Stufe
 * hat kein Latenzbudget (Hintergrundarbeit mit Ersatzwert), also zählt dort
 * der sparsamere Upstream, nicht der schnellste. Am 19.11.2026 mit demselben
 * Prompt wie oben gemessen: 8 von 8 richtig, Median 514 ms, max 994 ms.
 */
const MELIOUS_GEMMA_4_ECO = { provider: 'melious', model: GEMMA_31B_ON_MELIOUS_ECO } as const;

/**
 * Hinter dem Primär: dasselbe kleine Mistral-Modell bei zwei weiteren
 * Vertragspartnern. `cortecs/mistral-small-3.2-24b-instruct-2506`, gemessen am
 * 29.08.2026 gegen den lebenden Endpunkt, 3 Läufe, `max_tokens: 16`: HTTP 200,
 * `content: 'ja'`, 338/404/463 ms, Upstream `ovh`. `mistral/mistral-small-latest`
 * ist der dritte Vertragspartner, kein Reasoning-Modell. Melious steht nicht
 * mehr in der Kette: es ist der Primär (Regel 1 oben).
 */
/** Exportiert, weil `litellmRetired.ts` dasselbe Ziel braucht: der stillgelegte
 *  Verdigado-Alias `verdigado-pro` landet genau hier. Ein zweiter, handnotierter
 *  Modellname dort wäre die Art Doppelung, die diese Datei einsammelt. */
export const CORTECS_SMALL_32 = {
  provider: 'cortecs',
  model: 'mistral-small-3.2-24b-instruct-2506',
} as const;
const MISTRAL_SMALL = { provider: 'mistral', model: 'mistral-small-latest' } as const;

/** Die eine Kette der beiden kleinen Stufen. Sie teilen sie, weil sie dieselbe
 *  Arbeit in verschiedenem Tempo tun — die Stufen unterscheiden sich im
 *  Zeitbudget des Aufrufers, nicht in der Frage, wer einspringt. */
const SMALL_CHAIN = [CORTECS_SMALL_32, MISTRAL_SMALL] as const;

/**
 * Das dichte Gemma 4 31B — Primär und Ausweich kommen beide aus `gemmaHosts.ts`.
 *
 * Hier steht KEIN Host und KEIN Modellname mehr. Diese Stufen waren zwei von
 * sechs Stellen, die den Gemma-Host je einzeln notierten; welcher Anbieter ihn
 * bedient, entscheidet seit dem 25.08.2026 ausschliesslich jene Datei. Die
 * Begründung für die aktuelle Wahl steht dort, die Begründung dafür, dass
 * `pruefung` überhaupt ZWEI Seiten hat, unten bei der Stufe.
 *
 * Der Ausweich ist bewusst der jeweils ANDERE Vertragspartner und kein
 * Reservemodell: ein Einbruch bei einem Anbieter nimmt sonst beide Seiten.
 */
const GEMMA_PRIMARY = GEMMA_31B_PRIMARY;
const GEMMA_HEDGE = GEMMA_31B_ALTERNATE;

/** Mistral Large 4, direkt auf der Mistral-API — seit 12.10.2026 anstelle von
 *  Medium 3.5 (`mistral-medium-2604`). Die Messungen unten galten Medium 3.5. */
const MISTRAL_LARGE = 'mistral-large-4';

export const INTERMEDIATE_LANES = {
  /**
   * Kurze, schematische Ausgabe OHNE Latenzbudget: Hintergrundarbeit, die der
   * Aufrufer nicht abwartet und die bei Ausfall einen Ersatzwert hat
   * (Thread-Titel steht als Heuristik schon in der DB, bevor das Modell gefragt
   * wird). Die Stufe mit der grössten Stückzahl und den kleinsten Antworten —
   * also die, bei der ein Wechsel am meisten brächte und am wenigsten riskiert.
   */
  trivial: { ...MELIOUS_GEMMA_4_ECO, fallback: SMALL_CHAIN },

  /**
   * Der Hot Path: kurze Ausgabe, harte Zeitsperren, Routing-Wirkung.
   * Verschiebt nur, wer die Latenz unter Last gemessen hat.
   *
   * Die Aufrufer und ihre Zeitsperren, weil genau die den Spielraum dieser
   * Stufe bestimmen (alle über `pinned: 'standard'` an der Fassade). Die
   * Ausgabegrenze ist seit #5467 (08.11.2026) überall 8000 Tokens: eine enge
   * Grenze liess denkende Modelle leer antworten, die Kürze steht im Prompt.
   *
   *   editTargetResolver      900 ms   ← engste Sperre
   *   generationResolver     1500 ms
   *   docsIntentTiebreak     1500 ms
   *   queryRefineResolver    2500 ms
   *   PassageDistiller       3500 ms
   *   qualityGateNode          —
   *   briefGeneratorNode       —
   *   QueryExpansionService    —
   *   memoryImport             —
   *
   * Die Zeitsperren setzen voraus, dass diese Stufe NICHT denkt. Wer hier ein
   * denkendes Modell einsetzt, misst die Sperren neu.
   *
   * Dazu ZWEI Konstanten, die die Stufe weiterreichen und beim Zählen leicht
   * übersehen werden: `LANE` in `services/ai/lanes.ts` (bedient `image_picker`,
   * `gruenerator_ask`, `gruenerator_ask_grundsatz`).
   *
   * Eine gerissene Sperre liefert `null`, der Turn fällt auf Tier 4 durch und
   * zahlt den 27k-Zeichen-Prompt — die Quote, die die Dispositions-Serie
   * (#2272–#2279) von 18,1 % auf 3,0 % gedrückt hat. Das ist der Preis, den
   * eine zu langsame Wahl hier kostet, und er steht nicht in den Latenzzahlen.
   */
  standard: { ...MELIOUS_GEMMA_4_SPEED, fallback: SMALL_CHAIN },

  /**
   * Die Qualitätslatte: Zusammenfassungen, der Boards-Agent,
   * Deep-Research-Planung. (Die mem0-Extraktion war bis 01.09.2026 der vierte
   * Abnehmer. Das explizite Gedächtnis in `services/memory/` ruft ein Modell
   * nur beim Import, und zwar über `standard`.)
   *
   * Gemma 4 statt Small 4. Belegt ist EIN Grund, und der ist schmal: der
   * Zusammenfassungs-Prompt verlangt Überschriften „für Hauptthemen", Small 4
   * liefert im Mittel EINE (also nur einen Titel), Gemma 4 drei bis vier —
   * bei n = 2 Dokumenten. Wer diese Stufe wieder anfasst, sollte breiter messen.
   *
   * Dazu kommt, was keine Messung ist, aber zählt: Gemma 4 ist das
   * produktionserprobteste Modell im System — es bedient bereits alle
   * Text-Lanes und den Synth-Slot des Chat-Loops. Die Stufe zieht auf
   * denselben Host, bleibt in derselben Fallback-Kette, und hat als einziger
   * Kandidat einen gemessenen Energie-Koeffizienten (0,722 mWh/Ausgabe-Token),
   * womit `heavy` in der CO₂-Übersicht überhaupt erst auftaucht.
   *
   * Die compute-Suite (100 % gegen 94,1 %) taugt NICHT als Beleg für diese
   * Stufe — ihre Konsumenten sind mit diesem PR nach `compute` gezogen.
   *
   * ── 01.08.2026: umgezogen nach Scaleway, gleiche Modellfamilie ──
   *
   * `gemma-4-26b-a4b-it` — Gemma 4 als MoE mit 4B AKTIVEN Parametern. Der oben
   * notierte Preis („rund doppelte Latenz bei Zusammenfassungen, 4,9–6,1 s")
   * war der einzige Einwand gegen diese Stufe, und er verschwindet: gemessen
   * mit den ECHTEN Prompts aller drei Konsumenten, gegen das dichte 31B.
   *
   *   Konsument                                  26B-A4B      31B (vorher)
   *   Zusammenfassung, Überschriften/Doku (9×)   3,7 · 2,36s  3,7 · 5,28s
   *   classifyDeliverable (max_tokens=20, 12×)   12/12 · 0,34s 12/12 · 0,46s
   *   mem0-Extraktion, JSON gültig (3×)          3/3 · 0,51s  3/3 · 0,93s
   *   Prosa unter 10 parallelen Anfragen         p50 1,78s    p50 2,62s
   *
   * Die 5,28 s reproduzieren die oben notierten 4,9–6,1 s — die Messreihe ist
   * also anschlussfähig, nicht neu kalibriert. Inhaltstreue an 3 Dokumenten mit
   * präzisen Zahlen: keine erfundene Zahl auf beiden Seiten.
   *
   * EIN Befund brauchte eine Prompt-Zeile, keine Modellentscheidung: das 26B
   * fügte in 4 von 6 Läufen eine Wertung hinzu, die die Quelle nicht macht
   * (eine Befragungsnote „2,1" als „eher kritisch" gelesen). Mit der ergänzten
   * Regel in `SINGLE_PASS_PROMPT`/`REDUCE_PROMPT` („Bewerte nichts, was das
   * Dokument nicht selbst bewertet"): 0 von 6. Das 31B hatte die Lücke nur
   * überdeckt — dieselbe Diagnose wie bei Commit 27b8a205a.
   *
   * PREIS, bewusst angenommen: für dieses Modell existiert kein
   * Energie-Koeffizient, und weder Scaleway noch Cortecs melden Verbrauch
   * zurück. `heavy` fällt damit aus der CO₂-Übersicht (siehe
   * services/usage/energyFootprint.ts). Das Pariser Netz (24 g/kWh gegen
   * Italiens 270) spricht dafür, dass die reale Bilanz besser wird — beziffern
   * lässt sie sich nicht mehr. Schätzen aus der Geschwindigkeit lag im Repo
   * schon einmal um 62 % daneben.
   *
   * ── 21.08.2026: zurück auf das dichte 31B ──
   *
   * Diese Stufe fuhr seit dem 01.08.2026 die MoE-Variante `gemma-4-26b-a4b-it`,
   * und die Begründung oben gilt für sie unverändert. Sie ist trotzdem weg, aus
   * einem Grund, der nichts mit Qualität zu tun hat: das MoE war über Cortecs
   * an EINEN Unterauftragnehmer gebunden (scaleway), und der verschwand an
   * diesem Tag binnen einer Stunde aus dem Katalog — derselbe Aufruf, der um
   * 15:52 lief, antwortete um 16:31 mit
   * `No endpoint passed quantization_filter. Details: {scaleway: Provider not
   * in allowed providers}, {aki: Endpoint uses quantization}`. Der zweite
   * Endpunkt war quantisiert und fiel durch den Standardfilter, `scaleway
   * direkt` lief zur selben Zeit einwandfrei.
   *
   * Das dichte 31B lag zu diesem Zeitpunkt bei infercom UND berget — und liegt
   * dort wieder: die Gegenbehauptung vom 25.08.2026 ist am 29.08. live
   * widerlegt (Messung in services/ai/gemmaHosts.ts). Die tragende Reserve
   * dieser Stufe bleibt trotzdem der Melious-Hedge unten, weil er ein anderer
   * VERTRAGSPARTNER ist; der zweite Cortecs-Endpunkt hilft nur, solange Cortecs
   * als Ganzes gesund ist. Der Preis der MoE-Ablösung: sie antwortete
   * rund doppelt so schnell. Bezahlt wird er für Verfügbarkeit.
   *
   * KEIN Denk-Pin für dieses Modell: über Cortecs denkt es ohne Vorgabe nicht
   * (Messreihe in openAiReasoningStream.ts), die Falle unten greift hier also
   * nicht.
   *
   * MUSS MITKOMMEN, wenn diese Stufe je wieder ein DENKENDES Modell fährt: der
   * Client braucht dann einen erzwungenen `reasoning_effort: 'none'`
   * (cortecsRequestPolicy.ts). Ohne den antwortete das MoE mit LEEREM
   * `content` — auch bei max_tokens 1500, nach 5386 Zeichen Reasoning. Leerer
   * Inhalt ist für die Fassade kein Fehler, sondern startet die Fallback-Kette;
   * `classifyDeliverable` mit seinen 20 Token stirbt zuerst.
   *
   */
  heavy: {
    provider: GEMMA_PRIMARY.provider,
    model: GEMMA_PRIMARY.model,
    // Erst dieselben Gewichte beim anderen Vertragspartner — das ist die Lane,
    // die diese Stufe ohnehin kennt (GEMMA_31B_ALTERNATE). Dahinter Mistral
    // Medium 3.5, weil `heavy` lange Prosa schreibt und ein drittes Glied
    // dieser Güte braucht, nicht ein kleines Modell.
    fallback: [
      { provider: GEMMA_HEDGE.provider, model: GEMMA_HEDGE.model },
      { provider: 'mistral', model: MISTRAL_LARGE },
    ],
  },

  /**
   * Rechnen. Eigene Stufe, weil hier als Einzigem ein Modellfehler als
   * FALSCHE ZAHL beim Nutzer ankommt — überall sonst wird eine schwächere
   * Antwort nur schwächer.
   *
   * Primär ist Mistral Large 4 (`MISTRAL_LARGE`) — Entscheidung, nicht Messung.
   * Large 4 denkt IMMER mit `reasoning_effort: "low"` (`providerInstances.ts`
   * schreibt `none` darauf um, weil Mistral `none` für Large 4 ablehnt), und
   * `low` kostet noch ~100–200 versteckte Tokens, die gegen `max_tokens`
   * zählen. Sonde 08.11.2026 (Drahtkörper mitgeschnitten): mit `max_tokens`
   * 200 scheiterte der Verifizierer mit finish_reason=length, mit 500 kam eine
   * triviale JSON-Antwort in 3,5 s. Aufrufer dieser Stufe brauchen deshalb ein
   * großzügiges `maxOutputTokens` (Verifizierer 8000, Codegen 16000).
   *
   * Die Tabelle unten ist die HISTORISCHE Messung mit Mistral Medium 3.5 auf
   * der Mistral-API, die diese Stufe ursprünglich gewählt hat (bis 12.10.2026
   * war Medium Primär). Gemessen (17 Fälle × 3) schlug es beide Alternativen
   * auf JEDER Achse:
   *
   *            Treffer   p50       out-tok   mgCO₂/Aufruf
   *   Small 4   94,1 %    540 ms     68      nicht bezifferbar
   *   Gemma 4  100,0 %   1264 ms     69      12,97
   *   Medium   100,0 %   1144 ms     70       7,56
   *
   * Dass das GRÖSSTE Modell den kleinsten Fussabdruck hat, ist kein Fehler in
   * der Tabelle: es braucht pro Token 6,3× mehr Energie, läuft aber am
   * Pariser Netz (24 g/kWh statt 270). Bei ~70 Ausgabe-Tokens gewinnt der
   * Standort. Genau deshalb ist Medium hier vertretbar und als Dauer-Lane
   * nicht: `compute` feuert nur bei Rechen-/Zählfragen.
   *
   * `pandasComputeNode` hatte diese Entscheidung bereits einzeln getroffen
   * (eigenes `CODEGEN_MODEL` mit derselben Begründung). Diese Stufe sammelt
   * die Doppelung ein.
   */
  compute: {
    provider: 'mistral',
    model: MISTRAL_LARGE,
    // Die Reihenfolge steht in der Tabelle oben: Gemma 4 traf 100,0 % der
    // 17 Rechenfälle, Small 4 nur 94,1 %. Auf dieser Stufe ist ein Fehler eine
    // FALSCHE ZAHL beim Nutzer — die Kette folgt deshalb der Trefferquote und
    // nicht dem Energiewert.
    // Beide Gemma-Hosts aus gemmaHosts.ts: bis zum 28.10.2026 stand der zweite
    // als `MELIOUS_GEMMA_4` fest hier, und mit Melious als Primär wäre die Kette
    // zweimal derselbe Vertragspartner gewesen.
    fallback: [
      { provider: GEMMA_PRIMARY.provider, model: GEMMA_PRIMARY.model },
      { provider: GEMMA_HEDGE.provider, model: GEMMA_HEDGE.model },
    ],
  },

  /**
   * Prüfen, was ein anderes Modell geschrieben hat — mit eigenem Kontext.
   *
   * Konsumenten: die Nachschritte der Pipeline-Agenten
   * (`routes/chat/services/agentPipeline.ts`). Eigene Stufe und nicht `heavy`,
   * weil sich diese hier in zwei Punkten anders verhält als jeder andere
   * Zwischenschritt:
   *
   * 1. **Die Ausgabe ist lang, nicht kurz.** Ein Prüfbericht bringt
   *    Abdeckungstabelle, Befundtabelle und Korrekturvorschläge — Tausende
   *    Tokens, nicht 20. Die Reasoning-Falle aus dem Kopf dieser Datei
   *    (Denk-Tokens zählen gegen `max_tokens`, leerer `content` startet
   *    stillschweigend die Fallback-Kette) trifft deshalb umgekehrt: nicht das
   *    Budget ist zu klein, sondern der Bericht wäre unter einem knappen Deckel
   *    abgeschnitten. Die Aufrufer setzen `max_tokens` entsprechend hoch.
   * 2. **Ein Fehler ist hier eine übersehene Auslassung**, kein schwächerer
   *    Satz. Genau dafür wurde die Kette gebaut: der Lauf vom 13.08.2026 zeigte
   *    ein Modell, das seinen eigenen Text im eigenen Kontext bewertete und
   *    „keine schwierigen Stellen" meldete, während ein Ortsname fehlte.
   *
   * Modell: das dichte 31B, auf BEIDEN Seiten dasselbe — Primär über Cortecs,
   * Ausweich auf Melious. Es ist NICHT dasselbe wie `heavy`: diese Stufe zog am
   * 01.08.2026 auf die MoE-Variante um, weil die mit 4B aktiven Parametern
   * rund doppelt so schnell antwortet, und kam zurück, weil das dichte 31B den
   * Prüfbericht ausdrücklich besser trägt.
   *
   * ── 21.08.2026: warum Cortecs den Primär bekommt ──
   *
   * Gemessen am Prüf-Prompt, gestreamt, verschränkt, mit Aufwärmlauf, je fünf
   * ruhige Läufe und vier gleichzeitige:
   *
   *                        TTFT     Durchsatz    gesamt
   *   früherer Primär       129 ms   81,3 tok/s   5,06 s
   *   cortecs (infercom)   1122 ms  210,7 tok/s   2,81 s
   *
   * Der frühere Primär antwortet neunmal schneller AN, Cortecs generiert 2,6-mal schneller.
   * Der Gleichstand liegt bei rund 130 Ausgabe-Tokens — und diese Stufe hat
   * einen Deckel von 11.000. Auf einen ~3.000-Token-Bericht gerechnet: früher
   * 0,13 + 36,9 = 37 s, was die am 14.08.2026 gemessenen 35,9 / 36,9 s genau
   * trifft; Cortecs 1,1 + 14,2 = 15 s. Die Sekunde Anlauf ist bei dieser
   * Ausgabelänge belanglos, zumal die Kette hinter einer bereits gestreamten
   * Antwort läuft.
   *
   * Inhaltstreue war in 22 Läufen nicht unterscheidbar: beide Hosts fanden
   * jedes Mal eine eingebaute Auslassung UND einen Zahlendreher, mit
   * Abdeckungstabelle und Gesamturteil, ohne die Regeln der Einfachen Sprache
   * fälschlich als Mangel zu melden.
   *
   * ── 14.08.2026: warum es überhaupt zwei Seiten gibt ──
   *
   * Das damalige Primär-Modell antwortete an diesem Tag mit **3,7 tok/s** statt
   * der sonst gemessenen ~76 — der Host war gesund, es war dieses eine Modell. Ein Prüfbericht, der
   * ruhig 36 s braucht, brauchte 218 s und riss die Zeitsperre — auf dieselben
   * 3.000 Tokens gerechnet wären es 810 s gewesen.
   *
   * Der Ausweich ist deshalb kein Reservemodell, sondern derselbe Prüfer auf
   * einem anderen Vertragspartner: der Aufrufer schaltet ihn nach einer Frist
   * PARALLEL dazu. Dass Primär und Ausweich bei verschiedenen Anbietern liegen,
   * ist die ganze Absicht — ein Einbruch nimmt sonst beide Seiten. Dass Cortecs
   * `berget` als zweiten Endpunkt in der Hinterhand hat, stand hier, wurde am
   * 25.08.2026 als widerlegt gestrichen und ist seit dem 29.08.2026 wieder
   * belegt (Messung in services/ai/gemmaHosts.ts). Es ändert an dieser Stufe
   * nichts: was den Ausfallweg vom 14.08. trug, waren zwei
   * VERTRAGSPARTNER, nicht zwei Endpunkte innerhalb eines Routers.
   *
   * GreenPTs `gemma4` wäre der dritte Kandidat und ist es NICHT: welche
   * Gewichte es trägt, ist unbelegt (siehe GEMMA_4_GREENPT in
   * routes/chat/agents/providers.ts), und ein stilles Qualitätsgefälle ist
   * ausgerechnet beim Prüfschritt der teuerste Fehler.
   */
  pruefung: {
    provider: GEMMA_PRIMARY.provider,
    model: GEMMA_PRIMARY.model,
    hedge: { provider: GEMMA_HEDGE.provider, model: GEMMA_HEDGE.model },
    // Dasselbe Ziel wie der Hedge, aber ein anderer Auslöser: der Hedge greift
    // bei ZÄH (parallel, nach einer Frist), diese Kette bei FEHLSCHLAG
    // (nacheinander). Beides ist nötig — der Vorfall vom 14.08.2026 war zäh
    // (3,7 tok/s), der vom 29.08.2026 war ein harter 402.
    fallback: [
      { provider: GEMMA_HEDGE.provider, model: GEMMA_HEDGE.model },
      { provider: 'mistral', model: MISTRAL_LARGE },
    ],
  },
} as const satisfies Record<string, IntermediateLaneConfig>;

export type IntermediateLaneId = keyof typeof INTERMEDIATE_LANES;

/**
 * Provider und Modell einer Stufe.
 *
 * Aufrufer halten das Ergebnis als Modul-Konstante (`const LANE =
 * intermediateLane('trivial')`) und lesen `LANE.provider` / `LANE.model` — so
 * steht die Einordnung einmal oben in der Datei und nicht verstreut an jeder
 * Aufrufstelle.
 */
export function intermediateLane(lane: IntermediateLaneId): IntermediateLaneConfig {
  const config = INTERMEDIATE_LANES[lane];
  // DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md): die globale
  // Tabelle bleibt unverändert (parallele AT-Anfragen behalten ihre
  // Konfiguration), aber im beschränkten Request-Kontext wird jedes Large-4-Ziel
  // — Primär wie Ausweich (compute-Primär, heavy-Fallback) — auf den
  // Gemma-Primär umgebogen. Interne Stufen bekommen keine Ultra-Freigabe.
  if (!currentRestrictLarge4()) return config;
  const remap = (t: LaneTarget): LaneTarget =>
    isLarge4Target(t.provider, t.model)
      ? { provider: GEMMA_31B_PRIMARY.provider, model: GEMMA_31B_PRIMARY.model }
      : t;
  return {
    ...config,
    ...remap(config),
    fallback: config.fallback.map(remap),
  };
}
