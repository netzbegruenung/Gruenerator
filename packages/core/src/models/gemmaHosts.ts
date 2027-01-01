/**
 * Wer das dichte Gemma 4 31B bedient — die EINE Stelle, die das entscheidet.
 *
 * Gemma 4 schreibt das beste Deutsch im System und trägt deshalb fast alles,
 * was ein Nutzer als Text zu sehen bekommt: die 15 Textlanes in `lanes.ts`
 * (Antrag, Rede, Social, Leichte Sprache …), die Antwortlane des Chats, den
 * Synth-Slot des agentischen Loops und die Stufen `heavy` und `pruefung` der
 * Zwischenarbeit. Bis zum 25.08.2026 stand der Host an JEDER dieser Stellen
 * einzeln im Code — sechs Dateien, zwei Schreibweisen des Modellnamens, und
 * ein Anbieterwechsel war deshalb kein Handgriff, sondern eine Suche.
 *
 * Genau das ist hier aufgelöst. Ein Wechsel ist ab jetzt EINE Zeile: die
 * Zuweisung von `GEMMA_31B_PRIMARY` weiter unten.
 *
 * ── Warum ein Paar aus Provider UND Modell ──
 *
 * Dieselben Gewichte heissen bei den beiden Hosts verschieden — `gemma4-31b`
 * bei Regolo (seit 30.09.2026 abgeschaltet), `gemma-4-31b-it` bei Cortecs. Ein Wechsel, der nur den Provider
 * umhängt und den Modellnamen mitnimmt, erntet einen 404; genau das passierte
 * am 21.08.2026 beim Umzug einer Lane auf GreenPT. Deshalb ist der
 * Wechselpunkt ein Paar und kein Provider-String.
 *
 * ── Warum Melious seit dem 28.10.2026 der Primär ist ──
 *
 * Produktentscheidung, und die Messung des Tages steht ihr nicht im Weg:
 *
 *   - Melious MELDET Energie und CO₂ je Anfrage (`environment_impact`), seit
 *     Oktober 2026 auch im letzten Chunk eines Streams, samt dem Upstream, der
 *     tatsächlich gerechnet hat (`provider_id`, `location`). Cortecs nennt nur
 *     den Upstream; die Energie schätzen wir dort aus einem Koeffizienten.
 *   - Melious ist ein deutscher Anbieter.
 *   - `:balanced` geht teils an Melious' eigenen Knoten (FI, gemessen 23.09.
 *     und 07.10.2026), teils an infercom/DE.
 *
 * Gemessen am 28.10.2026, kurzer Prompt, je drei Läufe nacheinander:
 *
 *                          Upstream        gesamt
 *   melious :balanced      infercom/DE     4,3 / 2,2 / 1,5 s
 *   cortecs                infercom        4,9 / 2,8 / 1,3 s
 *
 * Gleicher Listenpreis (0,20 / 0,35 € je Mio. Tokens), Prompt-Caching bei
 * keinem der beiden (3,4k Tokens zweimal: `cached_tokens: 0` bzw. kein Feld).
 *
 * Was der Wechsel verschiebt: das Guthaben-Risiko. Melious' Guthaben war am
 * 27.10.2026 leer („Insufficient credits"); jetzt hängen alle Gemma-Lanes
 * zuerst daran. Aufgefangen wird es von der Ausweichkette (Cortecs), getragen
 * werden muss es von Auto-Top-up im Melious-Konto. Melious meldet ausserdem
 * `x-ratelimit-limit: 240` — das Fenster ist ungeprüft.
 *
 * ── Warum Cortecs vom 25.08. bis 28.10.2026 der Primär war ──
 *
 * Gemessen am 21.08.2026, gestreamt,
 * verschränkt, mit Aufwärmlauf, je fünf ruhige und vier gleichzeitige Läufe:
 *
 *                        TTFT     Durchsatz    gesamt
 *   früherer Primär       129 ms   81,3 tok/s   5,06 s
 *   cortecs (infercom)   1122 ms  210,7 tok/s   2,81 s
 *
 * Der Gleichstand liegt bei rund 130 Ausgabe-Tokens. Alles, was Gemma hier
 * schreibt, ist länger als das — eine Chat-Antwort, ein Antrag, eine Rede —,
 * also gewinnt der Durchsatz. Inhaltstreue war in 22 Läufen nicht
 * unterscheidbar. Die Sekunde Anlauf ist der Preis und wird bezahlt.
 *
 * ── Die Redundanz bei Cortecs: doch da, und einmal falsch abgeschrieben ──
 *
 * Cortecs führt das Modell bei ZWEI Endpunkten: `infercom` und `berget`.
 *
 * Hier stand vom 25.08. bis zum 29.08.2026 das Gegenteil — berget sei aus dem
 * Katalog verschwunden und über `allowed_providers` nicht erzwingbar
 * (`Endpoint uses quantization`). Beide Hälften sind am 29.08.2026 live
 * widerlegt:
 *
 *   GET /v1/models → gemma-4-31b-it: providers ['infercom', 'berget']
 *   (der Katalog führt 67 Modelle, nicht die hier notierten 16)
 *
 *   Aufruf                                   HTTP  x-cortecs-provider  Zeit
 *   ohne Vorgabe                              200  infercom            1218 ms
 *   allowed_providers: ['berget']             200  berget              1482 ms
 *   allowed_providers: ['berget'] + allow_q.  200  berget              1545 ms
 *   allowed_providers: ['infercom']           200  infercom            1140 ms
 *
 * Bemerkenswert daran: berget antwortet auch OHNE `allow_quantization`. Der
 * Quantisierungs-Filter, an dem der Versuch am 25.08. scheiterte, greift heute
 * nicht mehr.
 *
 * Was daraus NICHT folgt: dass sich am Verhalten dieser Datei etwas ändern
 * müsste. Die Wahl bleibt die des Routers. Was sich ändert, ist die
 * Begründung: die Reserve dieser Lane liegt nicht mehr AUSSCHLIESSLICH bei
 * `GEMMA_31B_ALTERNATE`, sondern zusätzlich beim Router selbst.
 *
 * Zwei Halbsätze standen an dieser Stelle bis zum 01.09.2026 falsch, und beide
 * sind an dem Tag nachgemessen:
 *
 *  - „Ohne Vorgabe wählt der Router weiterhin infercom." Von 46 Läufen ohne
 *    Pinning gingen 46 an **berget**. Eine Stunde später gingen drei von drei
 *    an infercom. Die Wahl ist also nicht fest, sondern wandert — was der
 *    Absatz oben ohnehin sagt, nur zog der Satz die gegenteilige Folgerung.
 *  - „und wir geben keine vor." Doch: `cortecsFetchWithPolicy` hängt an JEDE
 *    Anfrage `allowed_providers` (die elf souveränen Namen), `eu_native` und
 *    `allow_zero_data_retention`. Die Liste ist weit genug, dass beide
 *    Gemma-Upstreams darin stehen — am Verhalten ändert das nichts, an der
 *    Begründung alles.
 *
 * Was der Router NICHT tut: innerhalb einer Anfrage umschalten. Er wählt
 * einmal, und wenn dieser Upstream schweigt, schweigt die Anfrage — ein an
 * einen zähen Upstream gepinnter Zug lief am 01.09.2026 gemessen 301 s ohne
 * Fehler und ohne Wechsel. Die zwei Endpunkte sind Kapazität und ein zweiter
 * Vertrag, kein Failover pro Anfrage; das bleibt die Aufgabe von
 * `GEMMA_31B_ALTERNATE` und der Sibling-Kette in responseStreamingService.ts.
 *
 * Die Lehre, die hier bleiben soll: ein Katalogeintrag und ein
 * Erzwingungsversuch sind Momentaufnahmen eines fremden Systems. Aus einem
 * „geht heute nicht" wurde in dieser Datei ein „ist ein Ein-Endpunkt-Host",
 * und das wanderte als Tatsache in drei weitere Dateien. Wer den Befund
 * wiederholt, misst neu — der Aufruf steht oben.
 *
 * `GEMMA_31B_ALTERNATE` bleibt trotzdem die tragende Reserve, und zwar aus
 * einem Grund, den kein Endpunkt-Zählen berührt: es ist ein anderer
 * VERTRAGSPARTNER. Dass es die braucht, zeigte der 14.08.2026: das damalige
 * Primär-Modell antwortete mit 3,7 tok/s statt der sonst gemessenen ~76, der
 * Host selbst war gesund, es war dieses eine Modell dort — ein Prüfbericht, der
 * ruhig 36 s braucht, brauchte 218 s. Genau derselbe Ausfall ist auf infercom
 * möglich; dass berget daneben steht, hilft nur, wenn Cortecs als Ganzes
 * gesund ist.
 *
 * ── Was der Wechsel MITNIMMT, und was nicht ──
 *
 *  - **Denken: jeder Host hat seinen eigenen Hebel**, und keiner ist eine
 *    Stufe — Messreihe und Verdrahtung in `openAiReasoningStream.ts`.
 *  - **Bilder: der Katalog ist keine Quelle.** Er behauptete Bildfähigkeit,
 *    während infercom am 25.08.2026 einen echten Bild-Turn mit HTTP 500
 *    beantwortete; am 07.10.2026 kam derselbe Turn korrekt zurück. Was gilt,
 *    steht als `vision` in `modelDiscovery.ts`, gemessen am Endpunkt.
 *  - **Der CO₂-Ausweis bleibt.** `gemma-4-31b-it` erbt in
 *    `energyFootprint.ts` die gemessenen Koeffizienten des 31B — dieselben
 *    Gewichte, dieselbe Architektur. Das ist derselbe Schluss wie bei
 *    `verdigado-think` und ausdrücklich NICHT der, der beim MoE `26b-a4b`
 *    verweigert wurde: das ist eine andere Architektur.
 *
 * ── PREIS, bewusst angenommen ──
 *
 * Beide Hosts sind VORAUSBEZAHLT. Cortecs antwortet auf ein leeres Guthaben
 * mit HTTP 401 wie auf einen fehlenden Schlüssel, Melious mit „Insufficient
 * credits". Seit dem 28.10.2026 trifft das Melious-Guthaben den PRIMÄR, also
 * alle Gemma-Lanes auf einmal; die Ausweichkette (`GENERIC_FALLBACK` in
 * lanes.ts, abgeleitet aus dieser Datei) hat Cortecs als Ziel. Der eigentliche
 * Schalter ist Auto-Top-up in beiden Konten, nicht Code.
 *
 * F0/F1 (CLAUDE.md): die Modell-IDs sind Anbieter-Kennungen und Registry-IDs.
 * Sie werden hier benannt, nicht umbenannt.
 */

import { type ProviderName } from './providers.js';

export interface GemmaHost {
  readonly provider: ProviderName;
  readonly model: string;
  /**
   * Was der ENDPUNKT annimmt, nicht was die Gewichte tragen. Die beiden Hosts
   * sind hier nicht gleich gross, und eine zu grosse Zahl ist keine
   * Fehlermeldung, sondern eine stille Kürzung.
   */
  readonly contextWindow: number;
  /**
   * Die Kennung in `AVAILABLE_MODELS` (routes/chat/agents/providers.ts), die
   * GENAU diesen Host meint — nicht die Lane, die gerade primär ist.
   *
   * Sie steht hier, damit die Antwortlane ihren Ausweich-Zeiger ableiten kann,
   * statt ihn ein zweites Mal zu behaupten. F0/F1: `gemma-4-26b` heisst so aus
   * historischen Gründen und meint das dichte 31B über Cortecs; umbenannt wird
   * nichts, der Name steckt in persistierten Thread-Zuständen.
   */
  readonly laneId: string;
}

/** Melious' European routing endpoint serving the same Gemma 4 31B weights.
 *
 *  ── 128k, nicht die 256k der Hub-Seite. MESSSTAND 28./29.12.2026 ──
 *
 *  Nadel am Anfang, ungecacht, 7–20 Ausgabe-Tokens, `reasoning_effort: 'none'`,
 *  je Punkt ein Lauf, alle an `melious`/FR, alle gefunden:
 *
 *    Eingabe-Tokens   Werkzeuge   erstes Zeichen
 *         13.629         41            3,6 s
 *         29.243          –           10,7 s
 *         33.212         41           13,4 s    (`:eco` 15,4 s)
 *         47.894         41           23,4 s
 *         62.851         41           37,9 s    (`:eco` 37,2 s)
 *         92.625         41           80,5 s
 *        113.588          –          103,2 s
 *        117.557         41          121,3 s
 *        ~142k           –          400 `context_length_exceeded`, nach 0,6 s
 *
 *  Nicht gestreamt dauert es gleich lang (62.825 in 37,5 s, 88.720 in 74,3 s);
 *  die Trennung nach 60 s aus dem Abschnitt vom 23.09. gibt es nicht mehr.
 *  Werkzeuge ändern nichts ausser ihren Tokens. Das Einlesen wächst schneller
 *  als der Prompt, deshalb der eigene Zuschlag in `prefillAllowance.ts`.
 *  Seitdem bleibt jeder Zug auf seinem Flavor. Bis dahin ging ein Body ab
 *  ~108k Zeichen als `:speed` raus, das seit 22.12.2026 alles ablehnt (#6876).
 *
 *  Der Rest dieses Blocks ist ältere Messgeschichte.
 *
 *  Nadelprobe am 23.09.2026 (Markierung am Anfang, 20 Ausgabe-Tokens,
 *  `reasoning_effort: 'none'`): `:balanced` vermittelt an Melious' eigenen
 *  Knoten (`environment_impact.provider_id: 'melious'`, `location: 'FI'`), und
 *  der nimmt Prompt + Ausgabe bis rund 45.056 Tokens:
 *
 *    in=44.859  → 200, Nadel gefunden
 *    in≈45.050  → 400 `invalid_request_error` („malformed"), nach 0,5 s
 *    in≳131k    → 400 `context_length_exceeded` (Melious' eigene Vorprüfung)
 *
 *  Kein Byte-Limit (90 KB Ziffern scheitern, 214 KB Prosa gehen durch) und
 *  keine Zeitsperre (der 400 kommt sofort). Die Grenze ist also LAUT, nicht
 *  still — aber ein gegen 262k bemessener Prompt scheitert hier sicher.
 *
 *  Zweite Grenze, die kein Fenster ist: Melious' Gateway trennt nach 60 s.
 *  Der FI-Knoten brauchte für 42–44k Tokens Prompt 48–56 s bis zur Antwort und
 *  riss unter paralleler Last schon bei 26k die 60 s. Cortecs beantwortete
 *  dieselben Prompts in 3–6 s (infercom) bzw. 6–11 s (berget), 120k in 15 s.
 *  Bei kurzen Prompts ist Melious dagegen schneller: ~95 tok/s gegen ~40 tok/s
 *  bei 0–15k Kontext, gleiche Messung. Das war bis zum 28.10.2026 der Grund,
 *  warum Melious der Ausweich blieb; die Nachmessung vom 21.10.2026 (bei
 *  GEMMA_31B_ON_CORTECS) brachte 123k über `:balanced` in 27–43 s an infercom,
 *  also unter der 60-s-Kante. Wer lange Prompts reissen sieht, misst hier nach.
 *
 *  `:speed` vermittelte in allen Läufen an infercom/DE (131.072) — welcher
 *  Upstream antwortet, sagt Melious aber nicht zu. Am 07.10.2026 ging `:speed`
 *  mit 121.464 Tokens an `melious`/FI (Nadel gefunden, 12,5 s); 140k und 200k
 *  lehnte Melious auf allen Flavors sofort ab (`context_length_exceeded`) —
 *  über ~131k vermittelt es nicht weiter. Die 128k stehen deshalb mit
 *  derselben Reserve unter der Kante wie bei Cortecs, und ein Umrouten von
 *  `:speed` fiele als lauter 400 in die Fallback-Kette. `:eco` landete am
 *  07.10.2026 auf dem FI-Knoten, am 21.10.2026 auf berget/SE mit 198k — siehe
 *  die Nachmessung bei GEMMA_31B_ON_CORTECS.
 *
 *  NACHMESSUNG 19.12.2026: `:balanced` und `:eco` gehen jetzt an Melious'
 *  eigenen Knoten in FRANKREICH (`provider_id: 'melious'`, `location: 'FR'`,
 *  28 g/kWh laut Melious), `:speed` weiter an infercom/DE. Der FR-Knoten nahm
 *  121.651 Tokens an (177 s), die 45k-Kante oben gilt dort nicht mehr; die
 *  FI-Zahlen bleiben als Messstand stehen. Bei kurzen Prompts: 1.200 Ausgabe-
 *  Tokens in 17 s (~70 tok/s) gegen 4,5 s (~265 tok/s) auf `:speed`.
 *
 *  Bilder: am 23.09.2026 HTTP 400 auf einen echten Bild-Turn, am 02.10.2026
 *  HTTP 200 mit korrekten Antworten auf allen drei Flavors (#4008) — daher
 *  `vision: true` in `modelDiscovery.ts`. Mehrere Bilder pro Zug ungeprüft.
 *
 *  Denken: dieser Host denkt OHNE Vorgabe (Messreihe in
 *  `openAiReasoningStream.ts`). Abgeschaltet wird es auf dem SDK-Pfad
 *  (`meliousThinkingFetch.ts`), angeschaltet im Denk-Strom
 *  (`openAiReasoningStream.ts`). */
export const GEMMA_31B_ON_MELIOUS: GemmaHost = {
  provider: 'melious',
  model: 'gemma-4-31b:balanced',
  contextWindow: 128_000,
  laneId: 'gemma-melious',
};

/**
 * Dieselben Gewichte über Melious' `:speed`-Variante (infercom, DE). Gemessen am
 * 06.11.2026 mit einem echten Loop-Request (~10k Tokens): ~290 Tok/s statt ~37,
 * erstes Token 1,5–2 s ohne Prompt-Cache — und während einer Störung von
 * `:balanced` (erstes Token 34–88 s) unverändert schnell.
 *
 * Seit 22.12.2026 beantwortet Melious jede Anfrage an `:speed` mit HTTP 400
 * („malformed“, auch einen Einzeiler, #6876) und steht deshalb in keiner
 * Ausweichkette mehr. Es bleiben die wählbaren Varianten „Gemma 4 Speed“ und die
 * festen Pins (`firstPersonClaims.ts`, Lane `browser_agent`).
 *
 * Preis UNGEPRÜFT: der Kommentar vom 06.11.2026 nannte 0,20/0,35 € gegen
 * 0,10/0,30 € für `:balanced`, die Tabelle bei GEMMA_31B_ON_CORTECS (21.10.)
 * führt `:balanced` mit 0,20/0,35 und `:price` mit 0,10/0,30; die Preisseite
 * nennt am 06.11.2026 nur einen Preis für das Modell (0,10/0,30), keinen je
 * Flavor. Kein `GemmaHost`: Fenster und Lane gehören dem Melious-Host oben.
 */
export const GEMMA_31B_ON_MELIOUS_SPEED = {
  provider: 'melious' as const,
  model: 'gemma-4-31b:speed',
};

/** Kontextfenster von `:speed`: Infercom/DE vermittelt 131.072; 128k mit derselben Reserve wie beim Melious-Host oben (Messung 07.10.2026: über ~131k lehnt Melious sofort ab). Neben dem Ziel statt darin: das Ziel bleibt `{ provider, model }`, es läuft als Lane-Ziel und `AiCall.pinned` durch den Loop. */
export const GEMMA_31B_ON_MELIOUS_SPEED_CONTEXT_WINDOW = 128_000;

/**
 * Dieselben Gewichte über Melious' `:eco` (am 21.10.2026 an berget/SE
 * vermittelt, siehe die Nachmessung bei GEMMA_31B_ON_CORTECS). Fährt seit
 * 07.11.2026 die Lane „Klein" (`SMALL_ANSWER_LANE`). Werkzeug-Probe am selben
 * Tag: 88/88, p50 734 ms, p90 2,7 s. Preis laut Tabelle unten 0,25/0,50 €.
 */
export const GEMMA_31B_ON_MELIOUS_ECO = 'gemma-4-31b:eco';

/** Dieselben Gewichte über Cortecs, ohne Vorgabe an infercom vermittelt
 *  (Luxemburg, Verarbeitung Deutschland); `berget` steht daneben, siehe die
 *  Messung im Kopf dieser Datei.
 *
 *  ── 128k bleibt, obwohl der Router seit Oktober 2026 mehr annimmt ──
 *
 *  Nadelprobe am 07.10.2026 ohne `allowed_providers`-Vorgabe; ab 202k mit der
 *  vollen Weisung aus `cortecsFetchWithPolicy`, 141k ohne sie:
 *
 *    in=141.690 / 202.410 / 214.553  → 200, Nadel gefunden, `x-cortecs-provider: berget`
 *    in=227.690 / 238.844 / 247.919  → 200, Nadel NICHT gefunden,
 *                                      `x-cortecs-model: gemma-4-26b-a4b-it`, `scaleway`
 *
 *  Über 131k vermittelt der Router also selbst an berget, und über ~215k
 *  tauscht er still das MODELL — kein 400, ein anderes, kleineres Gemma. Den
 *  Tausch meldet `assertSovereignUpstream`. Gestreamt kam das erste Token bei
 *  berget erst nach dem ganzen Prefill (150k → 53 s, 195k → 77 s), weit hinter
 *  der 20-s-Frist in responseStreamingService.ts. Dazu zählen die Budgets
 *  geschätzte Tokens (Zeichen ÷ 4), die Kante aber echte. Ein grösseres Fenster
 *  hier hätte deshalb Fristen, Denk-Budget und Budgetierung des ganzen Chats
 *  mitgezogen. Was gross ist, geht ohnehin woandershin: Material ab
 *  MATERIAL_LANE_MIN_CHARS nimmt `auto` auf Mistral Medium 3.5 (262k), lange
 *  Verläufe fasst die Kompaktierung ab 24k Tokens zusammen, und ein Notebook
 *  mit 100 Passagen braucht im ungünstigsten Fall rund 113k.
 *
 *  ── 128k, per Nadelprobe bestätigt (23.09.2026, Issue #3067) ──
 *
 *  Der Katalog meldet seit dem 31.08.2026 `context_size: 262000`. Das gilt nur
 *  für EINEN der beiden Unteranbieter, und ohne Vorgabe wählt der Router pro
 *  Anfrage selbst — er nahm an diesem Tag in allen Läufen infercom.
 *
 *  Markierung am Anfang, 20 Ausgabe-Tokens, je Unteranbieter erzwungen
 *  (`allowed_providers`):
 *
 *                  in=59.530   in=120.008   in=140.747   in≈202k
 *    infercom      gefunden    gefunden     400          400
 *    berget        gefunden    gefunden     gefunden     —
 *
 *    infercom: „maximum context length is 131072 tokens"
 *    berget:   „maximum context length is 262144 tokens" (400 bei 281.833)
 *
 *  Die Decke ist also infercoms 131.072, und sie ist LAUT: kein Unteranbieter
 *  kürzte still, `usage.prompt_tokens` kam jedes Mal vollständig zurück. 128k
 *  bleibt, weil der Router infercom wählen darf; 262k wäre nur mit erzwungenem
 *  berget wahr, und das kostet gemessen die doppelte Zeit (120k: 36,7 s gegen
 *  15,0 s). Der Katalog beschreibt auch hier nicht den Endpunkt, sondern den
 *  günstigsten Fall.
 *
 *  Wer neu misst: Markierung an den ANFANG, bis zur Zielgrösse auffüllen, eine
 *  Grösse unter und eine über der Kante, BEIDE Unteranbieter einzeln — und
 *  `usage.prompt_tokens` zurücklesen, denn eine stille Kürzung zeigt sich dort
 *  und nicht im HTTP-Status. `scripts/probeCortecs.ts` ist die Vorlage.
 *
 *  ── Nachmessung 21.10.2026: 128k bleibt, und das ist die Empfehlung ──
 *
 *  Nadel am Anfang, 30 Ausgabe-Tokens, `reasoning_effort: 'none'` (soweit der
 *  Host ihn annimmt), `usage.prompt_tokens` zurückgelesen. Eine Messung je
 *  Punkt, Zeiten schwanken (Berget bei 46k: 23 s gegen 64 s).
 *
 *    Weg                              grösster Lauf, Nadel gefunden   erste Ablehnung
 *    Melious :balanced/:speed/ohne    123k, infercom/DE, 27–43 s      ab ~139k, sofort
 *    Melious :price                   123k, melious/FI, 132 s         150k
 *    Melious :eco                     198k, berget/SE, 97 s           205k
 *    Cortecs, infercom                123k, 24–43 s                   138k (131.072)
 *    Cortecs, auf berget gepinnt      198k, 170 s (150k: 51 s)        geschätzt 236k
 *    Mistral Large 4                  123,5k Mistral-Tokens, 13 s     Zeitüberschreitung bei
 *    (Katalog: 1.048.576)                                             228k/290k Ziel (400 s)
 *
 *  - Berget lehnt ab, wenn Cortecs' EIGENE Schätzung ~236k erreicht, obwohl der
 *    Deckel 262.144 heisst; die Schätzung liegt ~17 % über den echten Tokens.
 *    Nutzbar sind dort rund 200k echte Tokens, nicht 262k.
 *  - Die 45k-Kante von `:balanced` (Messung 23.09.) gilt nicht mehr: 123k gingen
 *    durch, an infercom. Welchen Upstream Melious wählt, bleibt unzugesagt.
 *  - Mistral zählt denselben Text ~30 % kleiner als Gemma (101k Mistral-Tokens
 *    ≙ 142k-Ziel). Bei ~101k fand Large 4 die Nadel in 2 von 4 Läufen, bei
 *    ~70k in 3 von 3. Gemessen ist nur diese eine Nadel, keine Textqualität.
 *
 *  Warum es bei 128k bleibt und KEINE Token-Weiche auf Mistral Large 4 dazukommt:
 *  der Chat bemisst Verlauf, Retrieval und Kompaktierung gegen das Fenster der
 *  Lane und kürzt darauf (`messagesForLane`); Material ab MATERIAL_LANE_MIN_CHARS
 *  nimmt `auto` ohnehin auf die Lane `mistral-medium-3.5`, und die fährt seit
 *  12.10.2026 Mistral Large 4 (262.144, `AVAILABLE_MODELS`). Was darüber hinaus
 *  gross wird, ist selten. Eine Weiche bei ~100k hiesse: Mistral-Preis für
 *  wenige Anfragen und ein Eingriff in Fristen und Budgetierung. Wer sie
 *  dennoch baut: bei ~100k
 *  Gemma-Tokens umschalten (≈ 70k bei Mistral, dort sauber) und bei
 *  `context_length_exceeded` von infercom einmal wiederholen — 120k liesse nur
 *  ~11k für Antwort und Schätzfehler.
 *
 *  Preise, € je Million Tokens, Stand 21.10.2026 (Katalog bzw. Preisseite des
 *  Anbieters, von Hand übernommen):
 *
 *                             Eingabe   Ausgabe
 *    Cortecs gemma-4-31b-it     0,20      0,35
 *    Melious :balanced          0,20      0,35
 *    Melious :price             0,10      0,30   (gemessen: melious/FI, langsam)
 *    Melious :eco               0,25      0,50
 *    Mistral Large 4            1,156     3,553  (gecachte Eingabe 0,119)
 *
 *  Beispiel, 100k Gemma-Tokens Prompt + 2k Ausgabe (≈ 70k bei Mistral): Gemma
 *  ≈ 0,021 €, Large 4 ≈ 0,088 € (mit Cache-Treffer ≈ 0,015 €). Der Aufpreis von
 *  rund 7 Cent je Anfrage kommt vor allem von der Eingabe (≈ 6 ct); die Ausgabe
 *  (≈ 10× Gemma) trägt bei 2k Tokens nur ≈ 0,6 ct bei. */
export const GEMMA_31B_ON_CORTECS: GemmaHost = {
  provider: 'cortecs',
  model: 'gemma-4-31b-it',
  contextWindow: 128_000,
  laneId: 'gemma-4-26b',
};

/**
 * DER WECHSELPUNKT. Diese beiden Zeilen, und sonst nichts.
 *
 * Sie müssen die beiden Seiten desselben Paares sein — der Ausweich ist
 * absichtlich ein anderer VERTRAGSPARTNER und kein Reservemodell, sonst nimmt
 * ein Einbruch beide Seiten. Ein Wechsel heisst: die zwei Zuweisungen tauschen.
 *
 * Bewusst KEIN `PRIMARY === X ? … : …`: der Doku-Generator
 * (`documentation/scripts/generate-models.mjs`) liest diese Datei per AST, um
 * die öffentliche Modell-Tabelle zu erzeugen, und ein Ternär ist für ihn nicht
 * auswertbar. Zwei benannte Zuweisungen sind ohnehin das, was man beim Lesen
 * sehen will.
 *
 * Was nach einem Wechsel zu prüfen ist:
 *   1. `modelDiscovery.ts` — trägt der neue Modellname Vision-/Reasoning-Flags?
 *      Ohne Eintrag ist `isVisionCapable` falsch und die Bild-Weiche greift.
 *   2. `energyFootprint.ts` — hat der neue Modellname einen Koeffizienten?
 *      Ohne ihn fällt die grösste Lane aus der CO₂-Übersicht.
 *   3. `openAiReasoningStream.ts` — kennt der neue Host einen Denk-Hebel, und
 *      welchen? Melious und Cortecs benutzen verschiedene.
 *   4. `modelSiblings.ts` und die Lane-Konfigurationen ziehen von selbst mit.
 */
export const GEMMA_31B_PRIMARY: GemmaHost = GEMMA_31B_ON_MELIOUS;
export const GEMMA_31B_ALTERNATE: GemmaHost = GEMMA_31B_ON_CORTECS;
