/**
 * Pandas Compute Node
 *
 * Codegen step for the run-then-answer spreadsheet flow: generates a short
 * pandas snippet (operating on the pre-loaded `df`) that answers the user's
 * aggregation question. The controller emits it as a `run_python` client_tool
 * interrupt; the browser executes it via Pyodide and posts the result back to
 * the resume endpoint, which feeds it into respondNode as `computedResult`.
 *
 * Only the code is generated here — no prose. The answer text is produced by
 * respondNode after the client returns the computed numbers.
 */

import { isTabularAttachment } from '../../../../routes/chat/services/attachmentProcessingService.js';
import { isFileItem, turnMaterialOf } from '../../../../routes/chat/services/materialItems.js';
import { aiText } from '../../../../services/ai/generate.js';
import { createLogger } from '../../../../utils/logger.js';

import { lastUserText } from './classifierHeuristics.js';

import type { ChatGraphState } from '../types.js';

const log = createLogger('ChatGraph:PandasCompute');

// Codegen quality is the whole point of this node (wrong column names or a
// wrong aggregation = a wrong number presented as ground truth). That is the
// same reason the `compute` stage exists, and this node had already made the
// decision on its own — it pinned Mistral Medium here while `computeNode` sat
// on the shared intermediate model. One place now; the stage carries the
// rationale and the measurement.
/**
 * Kalenderdatei aus einer Termin-Tabelle. Von Hand statt mit `icalendar`: das
 * Paket ist nicht in Pyodide und müsste samt `tzdata` als eigenes Wheel
 * ausgeliefert werden. Was es uns abnähme — Faltung, Escaping, VTIMEZONE —
 * steht deshalb hier als feste Regel; der VTIMEZONE-Block ist statisch, weil
 * die EU-Sommerzeitregel seit 1996 gilt (Europe/Vienna hat dieselben Regeln).
 */
export const ICS_RULE = String.raw`- Kalenderdatei (.ics) aus Terminen: von Hand nach RFC 5545 schreiben, ohne Zusatzpaket (icalendar ist nicht installiert). Aufbau: BEGIN:VCALENDAR, VERSION:2.0, PRODID:-//Gruenerator//DE, dann genau dieser Zeitzonen-Block: BEGIN:VTIMEZONE / TZID:Europe/Berlin / BEGIN:DAYLIGHT / TZOFFSETFROM:+0100 / TZOFFSETTO:+0200 / TZNAME:CEST / DTSTART:19700329T020000 / RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU / END:DAYLIGHT / BEGIN:STANDARD / TZOFFSETFROM:+0200 / TZOFFSETTO:+0100 / TZNAME:CET / DTSTART:19701025T030000 / RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU / END:STANDARD / END:VTIMEZONE (jedes "/" ist ein Zeilenende). Je Tabellenzeile ein VEVENT mit UID (str(uuid.uuid4()) + "@gruenerator"), DTSTAMP in UTC (z.B. 20261202T120000Z), SUMMARY und, wenn vorhanden, LOCATION und DESCRIPTION. Mit Uhrzeit: DTSTART;TZID=Europe/Berlin:20261215T180000 und DTEND;TZID=Europe/Berlin:… (ohne Endzeit-Spalte Start + 1 Stunde). Ohne Uhrzeit ganztägig: DTSTART;VALUE=DATE:20261215 und DTEND;VALUE=DATE mit dem Folgetag. Deutsche Datumsangaben mit dayfirst=True parsen; Zeilen ohne gültiges Datum überspringen und ihre Zahl printen. In Textwerten \ , ; und Zeilenumbrüche escapen (\\ \, \; \n). Zeilen länger als 75 Bytes falten (nach 75 Bytes "\r\n " einfügen, nie mitten in einem UTF-8-Zeichen). Alle Zeilen mit "\r\n" verbinden, mit "END:VCALENDAR\r\n" enden und mit open("termine.ics", "w", encoding="utf-8", newline="") schreiben; dann die Anzahl der Termine printen und "Datei erstellt: termine.ics".`;

const CODEGEN_PROMPT = `Du bist ein Python/pandas-Codegenerator. Im Browser läuft ein Python-Interpreter, in dem die Tabelle der*des Nutzer*in bereits als pandas-DataFrame \`df\` vorgeladen ist (pandas ist als \`pd\` importiert).

Antworte AUSSCHLIESSLICH mit einem JSON-Objekt dieser Form:
{"related": true, "code": "<python-code>"}

Regeln für den Code:
- Verwende die ECHTEN Spaltennamen aus dem Tabellen-Kontext (exakte Schreibweise).
- Arbeitsmappen mit mehreren Blättern: \`df\` ist das ERSTE Blatt; ALLE Blätter sind als \`sheets["Blattname"]\` verfügbar (Namen stehen im Tabellen-Kontext). Wähle das Blatt, dessen Spalten zur Frage passen.
- Mehrere Dateien (siehe Dateiname(n) im Arbeitsverzeichnis): verwende NIE \`df\`, auch wenn der Kontext \`df\` einem Blatt zuordnet — sprich jede Tabelle mit ihrem Dateinamen an: \`sheets["Dateiname.csv"]\`, \`sheets["Dateiname.xlsx"]\` (erstes Blatt der Arbeitsmappe) oder \`sheets["Dateiname.xlsx/Blattname"]\` (ein bestimmtes Blatt).
- Gib jedes Ergebnis mit \`print("Label:", wert)\` aus — ein klares deutsches Label pro Zeile (z.B. \`print("Gesamtgewinn:", round(gewinn, 2))\`).
- In der print-Ausgabe deutsche Schreibweise (nie in exportierten Dateien): Dezimalzahlen als \`f"{wert:,.2f}".replace(",", " ").replace(".", ",").replace(" ", ".")\` (→ 2.114,23), Datumswerte als \`wert.strftime("%d.%m.%Y")\` (→ 31.01.2004). Erst rechnen, dann formatieren.
- Halte den Code kurz und robust; keine Datei-/Netzwerkzugriffe, keine Plots.
- Rechne mit fehlenden Werten: nutze dropna() vor idxmax()/idxmin() und prüfe, dass Gruppierungs-Ergebnisse nicht NaN als Schlüssel liefern.
- Enthält die Tabelle bereits eine Spalte für die gefragte Größe (z.B. "Umsatz"), verwende NUR diese Spalte — leite sie NICHT zusätzlich aus anderen Spalten her (z.B. Menge*Einzelpreis) und addiere niemals beides.
- Enthält die Tabelle Gesamt- oder Zwischensummenzeilen (z.B. "Gesamt"/"Summe"-Label oder leere Schlüsselspalten am Tabellenende), schließe sie bei Aggregationen UND Gruppierungen aus — sonst verdoppeln sich Summen.
- Anteile, Margen und Quoten aggregiert berechnen (Summe Zähler / Summe Nenner), NICHT als Mittelwert von Zeilen-Quoten.
- Wünscht der*die Nutzer*in eine Datei/einen Export, schreibe sie ins Arbeitsverzeichnis (z.B. df.to_csv("export.csv", index=False)) und printe danach "Datei erstellt: export.csv" — die Datei wird automatisch zum Download angeboten.
${ICS_RULE}
- Nur gerade ASCII-Anführungszeichen (") im Code, keine typografischen.
- Wenn die Frage NICHTS mit den Tabellendaten zu tun hat (z.B. Allgemeinwissen, Textaufgaben ohne Bezug zu \`df\`), antworte mit {"related": false, "code": ""}`;

// Filling writes the ORIGINAL workbook with openpyxl instead of aggregating the
// pre-loaded `df`. pandas would round-trip the file through a DataFrame and drop
// formatting, formulas, merged cells and column widths — everything that makes a
// form a form. The file is already staged in the Pyodide FS under its exact
// upload name (runCore stages every attached file before running), so the code
// can just open it by name.
const FILL_PROMPT = `Du bist ein Python-Codegenerator. Im Browser läuft ein Python-Interpreter, in dem die hochgeladene Datei der*des Nutzer*in unter ihrem Originalnamen im Arbeitsverzeichnis liegt. Du sollst sie AUSFÜLLEN.

Antworte AUSSCHLIESSLICH mit einem JSON-Objekt dieser Form:
{"related": true, "code": "<python-code>"}

Regeln für den Code:
- .xlsx-Dateien: IMMER mit openpyxl bearbeiten, NIEMALS mit pandas. Nur openpyxl erhält Formatierung, Formeln, verbundene Zellen und Spaltenbreiten der Vorlage.
  \`import openpyxl\`, \`wb = openpyxl.load_workbook("<Originalname>")\`, \`ws = wb.active\` (oder \`wb["Blattname"]\`), Zellen per \`ws["B4"] = "Wert"\` bzw. \`ws.cell(row=4, column=2, value="Wert")\` setzen.
- .csv-Dateien: mit pandas bearbeiten und über \`to_csv(..., index=False)\` schreiben.
- .xls-Dateien (altes Format) können NICHT geschrieben werden: mit \`pd.read_excel\` lesen und das Ergebnis als .xlsx speichern (\`to_excel(..., index=False)\`). Weise in der Ausgabe per print darauf hin, dass das Format auf .xlsx gewechselt ist.
- Speichere IMMER unter einem NEUEN Dateinamen: Originalname ohne Endung + "_ausgefuellt" + Endung (z.B. \`wb.save("Vorlage_ausgefuellt.xlsx")\`). Überschreibe die Originaldatei NIEMALS — nur neu geschriebene Dateien werden zum Download angeboten.
- Verwende die ECHTEN Blatt- und Spaltennamen bzw. Zellbezüge aus dem Datei-Kontext. Rate keine Zellen: leite die Zielzelle aus der Beschriftung in der Nachbarzelle ab (Beschriftung in Spalte A → Wert in Spalte B derselben Zeile).
- Trage NUR Werte ein, die die*der Nutzer*in genannt hat oder die sich eindeutig aus der Datei berechnen lassen. Erfinde nichts; lass unklare Felder leer.
- Formelzellen NICHT überschreiben — sie rechnen sich selbst.
- PRÜFE NACH DEM SPEICHERN NACH: öffne die geschriebene Datei erneut (\`openpyxl.load_workbook("<Zieldatei>")\` bzw. \`pd.read_csv\`) und lies die befüllten Zellen zurück. Verlasse dich nie darauf, dass Schreiben allein geklappt hat.
- Printe für jedes Feld den ZURÜCKGELESENEN Wert im Format \`print("B4 = " + str(wert))\` und zum Schluss \`print("Datei erstellt: <Dateiname>")\`. Weicht ein zurückgelesener Wert ab oder ist leer, printe zusätzlich \`print("WARNUNG: <Zelle> konnte nicht gesetzt werden")\`.
- Keine Netzwerkzugriffe. Nur gerade ASCII-Anführungszeichen (") im Code, keine typografischen.
- Wenn die Anfrage nichts mit dem Ausfüllen dieser Datei zu tun hat, antworte mit {"related": false, "code": ""}`;

const MAX_TABLE_CONTEXT_CHARS = 8000;
/**
 * Obergrenze für erzeugten Code. Darüber wird NICHT gekürzt, sondern abgelehnt:
 * abgeschnittener Python-Code ist ein Syntaxfehler. Bis 12/2026 standen hier
 * 2000 Zeichen mit `slice` — eine ganze Umfrage-Auswertung (Verteilungen je
 * Spalte, Mittelwerte, Kommentare) brach dreimal mitten in einer Zeile ab
 * (live 01.12.2026, #6174). Ein Formular-Ausfüllen brauchte schon vorher 6000.
 */
const MAX_CODE_CHARS = 6000;

/** Strip accidental markdown fences — the prompt forbids them, but models slip. */
function stripCodeFences(raw: string): string {
  return raw
    .replace(/^\s*```(?:python|json)?\s*\n?/i, '')
    .replace(/\n?```\s*$/, '')
    .trim();
}

/**
 * Parse the codegen response. Primary path is JSON mode ({related, code});
 * the fallback treats the whole content as raw code.
 *
 * That fallback used to be the ONLY path. An earlier note here said only the
 * OpenAI-compatible adapters enforced JSON and that mistral dropped it — in
 * fact no adapter read `response_format` at all, so every caller that believed
 * it was in JSON mode was really just asking nicely in the prompt. The option
 * is honoured now; the lenient fallback stays, because a model under a format
 * constraint can still answer badly and losing the answer to a parse error
 * would be a worse failure than the one being fixed.
 */
export function parseCodegenResponse(raw: string): { related: boolean; code: string } {
  const stripped = stripCodeFences(raw);
  try {
    const parsed = JSON.parse(stripped) as { related?: unknown; code?: unknown };
    if (typeof parsed === 'object' && parsed !== null && typeof parsed.code === 'string') {
      return { related: parsed.related !== false, code: parsed.code.trim() };
    }
  } catch {
    /* not JSON — fall through to raw-code handling */
  }
  if (/^UNRELATED\b/.test(stripped)) return { related: false, code: '' };
  return { related: true, code: stripped };
}

/**
 * Head+tail truncation for oversized table text: the END of a spreadsheet is
 * load-bearing (GESAMT/Summen rows, latest months, data extent) — a head-only
 * slice hid a real user's total row from the codegen, which then summed it as
 * data. Cut on line boundaries so no half rows confuse the model.
 */
export function truncateTableContext(text: string, maxChars = MAX_TABLE_CONTEXT_CHARS): string {
  if (text.length <= maxChars) return text;
  const tailBudget = Math.floor(maxChars / 4);
  const headBudget = maxChars - tailBudget;
  const headCut = text.lastIndexOf('\n', headBudget);
  const head = text.slice(0, headCut > 0 ? headCut : headBudget);
  const tailCut = text.indexOf('\n', text.length - tailBudget);
  const tail = text.slice(tailCut > 0 ? tailCut + 1 : text.length - tailBudget);
  return `${head}\n... [Tabelle gekürzt] ...\n${tail}`;
}

/**
 * Collect column names + sample rows for the codegen prompt: extracted text of
 * tabular thread attachments (survives across turns) plus this turn's tables —
 * `threadAttachments` holds EARLIER turns only, so a workbook added in a
 * follow-up turn exists nowhere else (#7129) — then the current turn's
 * attachment context as fallback. The budget is split per file: cutting the
 * joined text dropped the column headers of every file but the first.
 */
function buildTableContext(state: ChatGraphState): string {
  const texts = new Map<string, string>();
  for (const a of state.threadAttachments ?? []) {
    if (!a.isImage && a.extractedText && isTabularAttachment(a.name, a.mimeType)) {
      texts.set(a.name, a.extractedText);
    }
  }
  for (const t of state.turnTabularTexts ?? []) texts.set(t.name, t.text);
  if (texts.size === 0) return truncateTableContext(state.attachmentContext ?? '');

  const perFile = Math.floor(MAX_TABLE_CONTEXT_CHARS / texts.size);
  return [...texts]
    .map(([name, text]) => truncateTableContext(`### ${name}\n${text}`, perFile))
    .join('\n\n');
}

/**
 * Exact upload names of the tabular attachments. Fill mode needs them verbatim
 * for `load_workbook(...)`, several files for `sheets[...]` — `buildTableContext` only carries them as a `###`
 * heading inside a possibly truncated blob, which is not a reliable source for
 * a file path. Falls back to the names in this turn's material when the
 * thread-attachment rows are not loaded yet (first turn).
 */
function tabularFileNames(state: ChatGraphState): string[] {
  const names = new Set([
    ...(state.threadAttachments ?? [])
      .filter((a) => !a.isImage && isTabularAttachment(a.name, a.mimeType))
      .map((a) => a.name),
    ...(state.turnTabularTexts ?? []).map((t) => t.name),
  ]);
  if (names.size > 0) return [...names];

  return turnMaterialOf(state)
    .filter(isFileItem)
    .map((item) => item.name)
    .filter((name) => isTabularAttachment(name, ''));
}

export { lastUserText } from './classifierHeuristics.js';

export async function pandasComputeNode(
  state: ChatGraphState,
  opts?: {
    previousCode?: string;
    previousError?: string;
    mode?: 'analyze' | 'fill';
    /** Aborts once nobody waits for the code any more (#6231). */
    signal?: AbortSignal;
  }
): Promise<{ pythonCode: string | null; computeFailed?: boolean }> {
  const startTime = Date.now();
  const isFill = opts?.mode === 'fill';
  const question = lastUserText(state) || state.searchQuery || '';
  const tableContext = buildTableContext(state);

  if (!question || !tableContext) {
    log.warn('[PandasCompute] Missing question or table context — skipping codegen');
    return { pythonCode: null };
  }

  try {
    // Error-correction round: the client executed the previous code and it
    // failed — regenerate with the failure in context (OpenWebUI-style loop).
    const correctionBlock = opts?.previousError
      ? `

Der vorherige Code-Versuch ist FEHLGESCHLAGEN.
Vorheriger Code:
${opts.previousCode ?? '(unbekannt)'}
Fehlermeldung: ${opts.previousError}

Analysiere den Fehler (z.B. falscher Spaltenname, falscher Typ) und schreibe korrigierten, lauffähigen Code.`
      : '';

    // Fill mode opens the file by path, and with several files `sheets` is
    // addressed by file name (#7129), so the exact upload names must be stated
    // outside the (truncatable) table blob.
    const fileNames = tabularFileNames(state);
    const fileBlock =
      fileNames.length > (isFill ? 0 : 1)
        ? `Dateiname(n) im Arbeitsverzeichnis (exakt so verwenden): ${fileNames.join(', ')}\n\n`
        : '';

    const userMessage = `${fileBlock}${isFill ? 'Datei-Kontext' : 'Tabellen-Kontext'} (Spaltennamen + Beispielzeilen):
${tableContext}

${isFill ? 'Auftrag' : 'Frage'} der*des Nutzer*in: ${question}${correctionBlock}

Schreibe den Python-Code.`;

    const content = await aiText({
      lane: 'chat_pandas_codegen',
      pinned: 'compute',
      system: isFill ? FILL_PROMPT : CODEGEN_PROMPT,
      prompt: userMessage,
      maxOutputTokens: 16000,
      temperature: 0.1,
      json: true,
      ...(opts?.signal && { signal: opts.signal }),
    });

    const parsed = parseCodegenResponse(content);
    const code = parsed.code;
    // Escape valve: the model judged the question unrelated to the table —
    // fall through to the normal pipeline instead of running pointless code.
    if (!parsed.related) {
      log.info('[PandasCompute] Question judged unrelated to the table — skipping');
      return { pythonCode: null };
    }
    if (!code) {
      log.error('[PandasCompute] Empty codegen response');
      return { pythonCode: null, computeFailed: true };
    }
    if (code.length > MAX_CODE_CHARS) {
      log.error(
        `[PandasCompute] Code too long (${code.length} > ${MAX_CODE_CHARS} chars) — not run`
      );
      return { pythonCode: null, computeFailed: true };
    }

    log.info(`[PandasCompute] Generated ${code.length} chars in ${Date.now() - startTime}ms`);
    return { pythonCode: code };
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : String(error);
    log.error(`[PandasCompute] Error: ${errMsg}`);
    return { pythonCode: null, computeFailed: true };
  }
}
