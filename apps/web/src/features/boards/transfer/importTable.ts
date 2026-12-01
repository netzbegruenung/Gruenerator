import {
  BoardImportError,
  buildImportedBoard,
  toLocalDay,
  type ImportedBoard,
  type SourceCard,
} from './buildBoard';

/**
 * Tabellen-Import (CSV, TSV, Excel, ODS) → Grünerator-Board. Deckt die Exporte
 * ab, die kein eigenes Format haben: Asana, Jira, MS Planner, GitHub Projects,
 * Todoist, Trello-CSV und Decks bzw. unser eigener CSV-Export.
 *
 * Welche Spalte was bedeutet, rät `guessMapping` an den üblichen Kopfzeilen; im
 * Dialog lässt sich jede Zuordnung ändern, denn eine falsch geratene Spalte
 * verteilt Karten still in die falschen Spalten.
 */

export type TableCell = string | number | boolean | Date;

export interface ImportTable {
  headers: string[];
  rows: TableCell[][];
}

export const TABLE_ROLES = [
  { id: 'title', label: 'Titel' },
  { id: 'status', label: 'Spalte' },
  { id: 'description', label: 'Beschreibung' },
  { id: 'labels', label: 'Labels' },
  { id: 'due', label: 'Fälligkeit' },
  { id: 'assignees', label: 'Zuständige' },
  { id: 'done', label: 'Erledigt' },
] as const;

export type TableRole = (typeof TABLE_ROLES)[number]['id'];
/** Rolle → Spaltenindex der Tabelle, `null` = nicht übernehmen. */
export type TableMapping = Record<TableRole, number | null>;

/** Kopfzeilen der gängigen Exporte, klein geschrieben; die erste passende Spalte gewinnt. */
const HEADER_HINTS: Record<TableRole, string[]> = {
  title: [
    'titel der karte',
    'card name',
    'aufgabenname',
    'task name',
    'name',
    'titel',
    'title',
    'summary',
    'zusammenfassung',
    'content',
    'aufgabe',
    'task',
  ],
  status: [
    'listenname',
    'list name',
    'list',
    'liste',
    'status',
    'section/column',
    'section',
    'abschnitt',
    'bucketname',
    'bucket name',
    'bucket',
    'spalte',
    'column',
    'stage',
  ],
  description: ['beschreibung', 'description', 'card description', 'notes', 'notizen', 'details'],
  labels: ['schlagworte', 'labels', 'label', 'bezeichnungen', 'tags', 'schlagwörter'],
  due: [
    'fälligkeitsdatum',
    'fälligkeit',
    'fällig am',
    'due date',
    'due',
    'fällig',
    'deadline',
    'enddatum',
  ],
  assignees: [
    'zugewiesene benutzer',
    'zugewiesen zu',
    'assigned to',
    'assignee',
    'assignees',
    'members',
    'mitglieder',
    'zuständig',
    'verantwortlich',
    'responsible',
  ],
  done: [
    'completed at',
    'abgeschlossen am',
    'completed',
    'abgeschlossen',
    'erledigt',
    'done',
    'fortschritt',
    'progress',
  ],
};

const normalizeHeader = (header: string) => header.trim().toLowerCase().replace(/\s+/g, ' ');

export function guessMapping(headers: string[]): TableMapping {
  const normalized = headers.map(normalizeHeader);
  const taken = new Set<number>();
  const mapping = {} as TableMapping;
  for (const { id } of TABLE_ROLES) {
    let found: number | null = null;
    for (const hint of HEADER_HINTS[id]) {
      const index = normalized.findIndex((h, i) => h === hint && !taken.has(i));
      if (index >= 0) {
        found = index;
        break;
      }
    }
    if (found !== null) taken.add(found);
    mapping[id] = found;
  }
  // Ohne erkannte Titelspalte nimmt man die erste — besser als gar keine Karte.
  if (mapping.title === null && headers.length > 0 && !taken.has(0)) mapping.title = 0;
  return mapping;
}

/**
 * Sieht die Kopfzeile nach einer Aufgabenliste aus? Dann wird eine Tabelle
 * beim allgemeinen Import ein Board, sonst eine Tabelle. Entscheidend ist eine
 * Status-/Listen-/Bucket-Spalte oder zwei Aufgabenmerkmale (Fälligkeit,
 * Zuständige, Erledigt, Labels) — eine Haushaltstabelle hat beides nicht.
 */
export function looksLikeTaskList(headers: string[]): boolean {
  const mapping = guessMapping(headers);
  if (mapping.status !== null) return true;
  const taskSignals = [mapping.due, mapping.assignees, mapping.done, mapping.labels];
  return taskSignals.filter((index) => index !== null).length >= 2;
}

function cellText(cell: TableCell | undefined): string {
  if (cell == null) return '';
  if (cell instanceof Date) return toLocalDay(cell) ?? '';
  return String(cell).trim();
}

const splitList = (value: string) =>
  value
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);

/**
 * Fälligkeit aus Tabellen: `Date` (Excel), ISO bzw. ATOM, `TT.MM.JJJJ` und
 * `M/T/JJJJ`. Bei Schrägstrichen gilt die US-Reihenfolge der englischen
 * Exporte, außer die erste Zahl kann kein Monat sein.
 */
export function parseDueCell(cell: TableCell | undefined): string | null {
  if (cell instanceof Date) return toLocalDay(cell);
  const text = cellText(cell);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(text);
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(text);
  const parts = dotted
    ? { day: dotted[1], month: dotted[2], year: dotted[3] }
    : slashed
      ? Number(slashed[1]) > 12
        ? { day: slashed[1], month: slashed[2], year: slashed[3] }
        : { day: slashed[2], month: slashed[1], year: slashed[3] }
      : null;
  if (parts) {
    const year = parts.year.length === 2 ? `20${parts.year}` : parts.year;
    const date = new Date(Number(year), Number(parts.month) - 1, Number(parts.day));
    return date.getMonth() === Number(parts.month) - 1 ? toLocalDay(date) : null;
  }
  return toLocalDay(text);
}

const DONE_WORDS = new Set([
  'true',
  'ja',
  'yes',
  'x',
  '1',
  'erledigt',
  'abgeschlossen',
  'done',
  'completed',
  'complete',
]);

/** Ein Datum („abgeschlossen am") oder ein Ja-Wort zählt als erledigt. */
function isDoneCell(cell: TableCell | undefined): boolean {
  if (cell instanceof Date) return true;
  if (typeof cell === 'boolean') return cell;
  const text = cellText(cell).toLowerCase();
  return DONE_WORDS.has(text) || parseDueCell(text) !== null;
}

const UNSORTED = 'Ohne Spalte';

export function tableToBoard(
  table: ImportTable,
  mapping: TableMapping,
  title: string,
  createdBy: string
): ImportedBoard {
  if (mapping.title === null) throw new BoardImportError('Wähle aus, welche Spalte den Titel hat.');
  const at = (row: TableCell[], role: TableRole) => {
    const index = mapping[role];
    return index === null ? undefined : row[index];
  };

  const columnKeys = new Map<string, string>();
  const labelKeys = new Map<string, string>();
  const keyFor = (map: Map<string, string>, name: string) => {
    let key = map.get(name);
    if (!key) {
      key = String(map.size + 1);
      map.set(name, key);
    }
    return key;
  };

  const cards: SourceCard[] = [];
  table.rows.forEach((row, i) => {
    const cardTitle = cellText(at(row, 'title'));
    if (!cardTitle) return;
    const columnName = mapping.status === null ? 'Offen' : cellText(at(row, 'status')) || UNSORTED;
    cards.push({
      key: String(i + 1),
      columnKey: keyFor(columnKeys, columnName),
      title: cardTitle,
      description: cellText(at(row, 'description')),
      due: parseDueCell(at(row, 'due')),
      labelKeys: splitList(cellText(at(row, 'labels'))).map((name) => keyFor(labelKeys, name)),
      assignees: splitList(cellText(at(row, 'assignees'))),
      done: mapping.done !== null && isDoneCell(at(row, 'done')),
    });
  });

  if (cards.length === 0) throw new BoardImportError('Die Tabelle enthält keine Zeile mit Titel.');

  return {
    key: 'table',
    ...buildImportedBoard(
      {
        title,
        columns: [...columnKeys].map(([name, key]) => ({ key, name })),
        labels: [...labelKeys].map(([name, key]) => ({ key, name })),
        cards,
      },
      'table',
      createdBy
    ),
  };
}

/**
 * Text einer CSV-Datei: die BOM entscheidet über UTF-16 (Deck, unser Export),
 * ohne BOM UTF-8 mit Windows-1252 als Rückfall (CSV aus deutschem Excel).
 * `TextDecoder` entfernt die BOM selbst.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * Windows-1252 nimmt jedes Byte an, also wird auch Binärmüll mit `.csv`-Endung
 * „Text". Steuerzeichen außer Tab und Zeilenumbruch kommen in echten Tabellen
 * praktisch nicht vor; ab 2 % gilt die Datei als binär.
 */
function looksBinary(text: string): boolean {
  let control = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0) return true;
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) control++;
  }
  return text.length > 0 && control / text.length > 0.02;
}

const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b;
const isOle = (bytes: Uint8Array) => bytes[0] === 0xd0 && bytes[1] === 0xcf;

/** Erstes Tabellenblatt; die erste nicht leere Zeile ist die Kopfzeile. */
export async function readTable(bytes: Uint8Array): Promise<ImportTable> {
  const XLSX = await import('xlsx');
  const binary = isZip(bytes) || isOle(bytes);
  const text = binary ? '' : decodeText(bytes);
  if (!binary && looksBinary(text)) {
    throw new BoardImportError('Die Datei ist keine Textdatei. Ist sie beschädigt?');
  }
  let workbook: ReturnType<typeof XLSX.read>;
  try {
    workbook = binary
      ? XLSX.read(bytes, { type: 'array', cellDates: true })
      : // `raw`: Werte bleiben Text, sonst macht SheetJS aus „1.12." eine Zahl.
        XLSX.read(text, { type: 'string', raw: true });
  } catch {
    // SheetJS meldet englisch und technisch („Unsupported ZIP encryption").
    throw new BoardImportError(
      'Die Tabelle konnte nicht gelesen werden. Ist die Datei beschädigt?'
    );
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new BoardImportError('Die Datei enthält keine Tabelle.');
  const matrix = XLSX.utils.sheet_to_json<TableCell[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
    blankrows: false,
  });
  const [header, ...rows] = matrix.filter((row) => row.some((cell) => cellText(cell) !== ''));
  if (!header) throw new BoardImportError('Die Tabelle ist leer.');
  return { headers: header.map((cell) => cellText(cell)), rows };
}
