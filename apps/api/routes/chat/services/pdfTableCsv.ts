/**
 * Tabellen aus dem ausgelesenen Text eines PDFs als CSV — damit eine Umfrage,
 * die als PDF kommt, denselben Weg nimmt wie eine hochgeladene CSV:
 * `tabelle_auswerten` hängt, und Pyodide rechnet mit einem echten `df` (#6174).
 *
 * Die Tabellen liegen schon im Text: Tabellenseiten gehen an Mistral OCR bzw.
 * Docling und kommen als Markdown-Pipe-Tabellen zurück (`OcrService.applyTablePages`).
 * `tableFormat` von Mistral liefert gemessen denselben Inhalt, nur als eigenes
 * Objekt — der Text hier deckt dafür beide Anbieter ab.
 *
 * Eine Tabelle über mehrere Seiten steht als ein Stück je Seite im Text, getrennt
 * nur durch `## Seite N`. Solche Stücke werden zusammengeführt: mit wiederholter
 * Kopfzeile fällt die Kopie weg, ohne sie ist die erste Zeile des Folgestücks
 * eine Datenzeile.
 */

export interface PdfTable {
  header: string[];
  rows: string[][];
}

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const PAGE_MARKER = /^##[ \t]*Seite[ \t]+\d+[ \t]*$/;

/** Unter so vielen Datenzeilen ist es keine Datentabelle, sondern Layout. */
const MIN_DATA_ROWS = 3;

function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  // Eine umgebrochene Datumszelle kommt als „2026- 10-02" an (live 01.12.2026).
  return inner.split(/(?<!\\)\|/).map((c) =>
    c
      .replace(/\\\|/g, '|')
      .replace(/(\d)- (\d)/g, '$1-$2')
      .trim()
  );
}

function sameRow(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((c, i) => c === b[i]);
}

/** Die Pipe-Tabellen mit Kopf (Kopfzeile + Trennzeile), seitenübergreifend zusammengeführt. */
export function extractPdfTables(text: string): PdfTable[] {
  const lines = (text ?? '').split('\n');
  const tables: PdfTable[] = [];
  /** Nur Leer- und Seitenmarkenzeilen seit dem Ende der letzten Tabelle. */
  let onlyBreakSinceLast = false;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (TABLE_ROW.test(line) && i + 1 < lines.length && SEPARATOR.test(lines[i + 1])) {
      const header = cells(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && TABLE_ROW.test(lines[j])) {
        rows.push(cells(lines[j]));
        j++;
      }
      const prev = tables.at(-1);
      if (prev && onlyBreakSinceLast && prev.header.length === header.length) {
        // Fortsetzung auf der nächsten Seite: wiederholter Kopf fällt weg,
        // ein anderer „Kopf" ist die erste Datenzeile.
        const continued = sameRow(prev.header, header) ? rows : [header, ...rows];
        // Der Umbruch hat die letzte Zeile zerteilt: der Rest kommt als Zeile mit
        // leerer erster Zelle an („|   |  | … | schmal |", live 01.12.2026) und
        // gehört zellenweise an die Zeile davor, sonst entstünde eine Phantom-Antwort.
        const first = continued[0];
        const last = prev.rows.at(-1);
        if (first && last && first[0] === '' && first.length === last.length) {
          continued.shift();
          first.forEach((cell, k) => {
            if (cell) last[k] = last[k] ? `${last[k]} ${cell}` : cell;
          });
        }
        prev.rows.push(...continued);
      } else {
        tables.push({ header, rows });
      }
      onlyBreakSinceLast = true;
      i = j;
      continue;
    }
    if (line.trim() !== '' && !PAGE_MARKER.test(line)) onlyBreakSinceLast = false;
    i++;
  }
  return tables.filter((t) => t.header.length >= 2 && t.rows.length >= MIN_DATA_ROWS);
}

const PDF_EXT = /\.pdf$/i;

/** Name der CSV zur Tabelle `index` von `count` aus `pdfName`. */
export function pdfTableFileName(pdfName: string, index: number, count: number): string {
  const base = pdfName.replace(PDF_EXT, '');
  return count === 1 ? `${base} (Tabelle).csv` : `${base} (Tabelle ${index + 1}).csv`;
}

/**
 * Ist das eine aus einem PDF gezogene Tabelle (Namen aus `pdfTableFileName`)?
 * Rechnen lässt sie sich, ausfüllen nicht: es gibt keine Datei der Person, in
 * die etwas zurückgeschrieben würde.
 */
export function isPdfTableCsvName(name: string): boolean {
  return /\s\(Tabelle(?: \d+)?\)\.csv$/.test(name);
}

/**
 * Hat dieses PDF eine Tabelle als CSV neben sich (Namen aus `pdfTableFileName`)?
 * Dann wird sie gerechnet, und ihre Zeilen dürfen nicht als Quelle daneben
 * liegen: live 01.12.2026 las das Modell sonst 34-mal `dokumente_lesen` und
 * zählte selbst, statt `tabelle_auswerten` zu rufen. Der Fließtext des PDFs
 * bleibt Quelle (`withoutTableRows`) — bis 12/2026 fiel das ganze PDF weg, und
 * auf „Was ist das für ein Dokument?" kam „du hast kein Dokument angehängt".
 */
export function isPdfWithTableCsv(title: string, attachmentNames: readonly string[]): boolean {
  if (!PDF_EXT.test(title)) return false;
  const prefix = `${title.replace(PDF_EXT, '')} (Tabelle`;
  return attachmentNames.some((n) => n.startsWith(prefix) && n.endsWith(').csv'));
}

/** Der Text ohne Pipe-Tabellenzeilen: was von einem PDF-Auszug neben seiner
 *  gerechneten Tabelle (`isPdfWithTableCsv`) zitierbar bleibt. */
export function withoutTableRows(text: string): string {
  return text
    .split('\n')
    .filter((line) => !TABLE_ROW.test(line) && !SEPARATOR.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Das PDF unter `pdfNames`, aus dessen Tabelle `name` abgeleitet ist, sonst null. */
export function pdfTableParent(name: string, pdfNames: readonly string[]): string | null {
  return pdfNames.find((pdf) => isPdfWithTableCsv(pdf, [name])) ?? null;
}

/**
 * Welche Thread-Anhänge in einen Folge-Turn kommen: die `limit` neuesten
 * Dateien, die die Person selbst geschickt hat, und dazu die Tabellen-CSVs der
 * PDFs darunter. Die abgeleiteten CSVs zählen nicht mit — sonst füllt ein Upload
 * von vier PDFs mit Tabellen das Fenster allein mit CSVs und schiebt die PDFs
 * hinaus (#6599). `rows` neueste zuerst; zurück kommen die Ids der Auswahl.
 */
export function attachmentWindowIds(
  rows: ReadonlyArray<{ id: string; name: string }>,
  limit: number
): Set<string> {
  const pdfNames = rows.filter((r) => PDF_EXT.test(r.name)).map((r) => r.name);
  const parentOf = new Map(rows.map((r) => [r.id, pdfTableParent(r.name, pdfNames)]));
  const uploads = rows.filter((r) => parentOf.get(r.id) == null).slice(0, limit);
  const keptPdfs = new Set(uploads.map((r) => r.name));
  const ids = new Set(uploads.map((r) => r.id));
  for (const r of rows) {
    const parent = parentOf.get(r.id);
    if (parent != null && keptPdfs.has(parent)) ids.add(r.id);
  }
  return ids;
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** RFC 4180, Komma als Trenner — `read_csv(sep=None)` im Browser erkennt es. */
export function tableToCsv(table: PdfTable): string {
  // Eine verbundene Zelle kommt als kürzere Zeile an; read_csv bricht an einer
  // ungleichen Feldzahl ab, also wird mit leeren Feldern aufgefüllt.
  const width = table.header.length;
  const pad = (row: string[]) =>
    row.length >= width ? row : [...row, ...Array<string>(width - row.length).fill('')];
  return (
    [table.header, ...table.rows].map((row) => pad(row).map(csvField).join(',')).join('\n') + '\n'
  );
}
