import { getBoardDoneStatusId } from '@gruenerator/shared/utils';

import {
  FIELD_IDS,
  serializeAssignees,
  type ChecklistGroup,
  type Field,
  type Row,
  type SelectOption,
} from '../types';
import {
  COLUMN_COLORS,
  DEFAULT_FIELDS,
  DEFAULT_KANBAN_VIEW,
  createDefaultRow,
} from '../utils/boardDefaults';

import type { BoardInitialStructure } from '../hooks/useBoardState';

/**
 * Gemeinsamer Zielbau aller Board-Importe (Nextcloud Deck, Trello, Wekan, CSV).
 * Jeder Parser übersetzt sein Format in `SourceBoard`; Spalten, Labels,
 * Erledigt-Regel und Zeilen baut nur diese Datei.
 */

export interface SourceColumn {
  /** Stabil innerhalb der Quelle; wird Teil der Options-Id. */
  key: string;
  name: string;
}

export interface SourceLabel {
  key: string;
  name: string;
  /** `#rrggbb`; fehlt sie, wird eine Board-Farbe vergeben. */
  color?: string | null;
}

export interface SourceCard {
  key: string;
  /** `SourceColumn.key` der Spalte, in der die Karte steht. */
  columnKey: string;
  title: string;
  description?: string | null;
  /** Lokaler Tag `YYYY-MM-DD`. */
  due?: string | null;
  labelKeys?: string[];
  assignees?: string[];
  /** In der Quelle abgehakt — landet in der Erledigt-Spalte. */
  done?: boolean;
  archived?: boolean;
  createdAt?: string | null;
  checklists?: ChecklistGroup[];
}

export interface SourceBoard {
  title: string;
  columns: SourceColumn[];
  labels: SourceLabel[];
  cards: SourceCard[];
}

export interface ImportedBoard {
  /** Schlüssel für die Auswahlliste, eindeutig innerhalb einer Datei. */
  key: string;
  title: string;
  structure: BoardInitialStructure;
  /** Karten im Board, archivierte mitgezählt. */
  cardCount: number;
}

/** Fehler mit einem Satz, der so im Dialog stehen kann. */
export class BoardImportError extends Error {}

const columnColor = (i: number) => COLUMN_COLORS[(i % (COLUMN_COLORS.length - 1)) + 1];

/** Zeitpunkt (ISO o. ä.) oder `Date` → lokaler Tag `YYYY-MM-DD`, sonst `null`. */
export function toLocalDay(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Benannte Label-Farben aus Trello und Wekan (beide nutzen dieselben Namen,
 * Trello zusätzlich mit `_dark`/`_light`) → gedeckte Board-Töne.
 */
const NAMED_COLORS: Record<string, string> = {
  green: '#61bd4f',
  yellow: '#f2d600',
  orange: '#ff9f1a',
  red: '#eb5a46',
  purple: '#c377e0',
  blue: '#0079bf',
  sky: '#00c2e0',
  lime: '#51e898',
  pink: '#ff78cb',
  black: '#344563',
  white: '#dfe1e6',
  navy: '#26408b',
  darkgreen: '#3a7d44',
  crimson: '#a4262c',
  plum: '#8e4585',
  peachpuff: '#ffdab9',
  gold: '#d4a017',
  slateblue: '#6a5acd',
  magenta: '#c71585',
  indigo: '#4b0082',
  silver: '#a9a9a9',
};

export function namedColor(name: string | null | undefined): string | null {
  if (!name) return null;
  return NAMED_COLORS[name.toLowerCase().replace(/_(dark|light)$/, '')] ?? null;
}

/**
 * `prefix` trennt die Ids je Quelle (`status-trello-…`), damit ein späterer
 * Import ins selbe Board nichts überschreibt.
 */
export function buildImportedBoard(
  source: SourceBoard,
  prefix: string,
  createdBy: string
): Omit<ImportedBoard, 'key'> {
  const statusId = (key: string) => `status-${prefix}-${key}`;
  const statusOptions: SelectOption[] = source.columns.map((column, i) => ({
    id: statusId(column.key),
    name: column.name,
    color: columnColor(i),
  }));

  const labelOptions: SelectOption[] = source.labels.map((label, i) => ({
    id: `label-${prefix}-${label.key}`,
    name: label.name,
    color: label.color ?? columnColor(i),
  }));
  const labelIds = new Set(source.labels.map((l) => l.key));

  const withOptions = (status: SelectOption[]): Field[] =>
    DEFAULT_FIELDS.map((field) => {
      if (field.id === FIELD_IDS.STATUS)
        return { ...field, typeOptions: { ...field.typeOptions, options: status } };
      if (field.id === FIELD_IDS.LABELS)
        return { ...field, typeOptions: { ...field.typeOptions, options: labelOptions } };
      return field;
    });

  // Die Quellen haken Karten einzeln ab, das Board über eine Erledigt-Spalte.
  // Heißt eine Spalte schon so („Erledigt", „Done" …), landet sie dort; sonst
  // kommt eine dazu.
  let doneStatusId = getBoardDoneStatusId(withOptions(statusOptions));
  if (!doneStatusId && source.cards.some((card) => card.done)) {
    doneStatusId = statusId('done');
    statusOptions.push({ id: doneStatusId, name: 'Erledigt', color: columnColor(0), isDone: true });
  }
  const fields = withOptions(statusOptions);

  const rows: Row[] = source.cards.map((card) => {
    const columnStatus = statusId(card.columnKey);
    const isDone = !!card.done && !!doneStatusId && doneStatusId !== columnStatus;
    const base = createDefaultRow(isDone ? (doneStatusId as string) : columnStatus, createdBy);
    return {
      ...base,
      id: `row-${prefix}-${card.key}`,
      ...(card.createdAt ? { createdAt: card.createdAt } : {}),
      ...(card.archived ? { archivedAt: new Date().toISOString() } : {}),
      ...(isDone ? { statusBeforeDone: columnStatus } : {}),
      cells: {
        ...base.cells,
        [FIELD_IDS.TITLE]: card.title,
        [FIELD_IDS.DESCRIPTION]: card.description ?? '',
        [FIELD_IDS.DUE_DATE]: card.due ?? null,
        [FIELD_IDS.LABELS]: (card.labelKeys ?? [])
          .filter((key) => labelIds.has(key))
          .map((key) => `label-${prefix}-${key}`),
        [FIELD_IDS.ASSIGNEE]: serializeAssignees(
          (card.assignees ?? []).map((name) => ({ id: '', name, avatarRobotId: 1 }))
        ),
        ...(card.checklists?.length
          ? { [FIELD_IDS.CHECKLIST]: JSON.stringify(card.checklists) }
          : {}),
      },
    };
  });

  return {
    title: source.title.trim() || 'Importiertes Board',
    structure: { fields, rows, views: [DEFAULT_KANBAN_VIEW] },
    cardCount: rows.length,
  };
}
