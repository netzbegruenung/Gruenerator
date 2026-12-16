import {
  boardStatusOptions,
  dedupeBoardEntries,
  getBoardDoneStatusId,
} from '@gruenerator/shared/utils';

import { FIELD_IDS, parseAssignees, type Field, type Row, type SelectOption } from '../types';

import type * as Y from 'yjs';

/**
 * Grünerator-Board → Nextcloud Deck, in den beiden Formaten, die Deck selbst
 * anbietet (`src/services/BoardApi.js`, `exportBoard`):
 *
 * - **JSON** in der Form von Decks „Board exportieren" (`{ boards: [...] }`,
 *   Stacks als Objekt nach Id). Decks Importer (`DeckJsonService.php`) liest
 *   daraus Board, Labels, Stacks und Karten; Datumsfelder müssen ATOM sein
 *   (`2026-11-02T07:00:00+00:00`), ein `toISOString()` mit `.000Z` parst er nicht.
 *   Zuständige bleiben leer: Deck löst sie über Nextcloud-Konten auf, die es für
 *   Grünerator-Profile nicht gibt.
 * - **CSV** wie Deck sie schreibt: Tab-getrennt, jedes Feld in Anführungszeichen,
 *   CRLF, UTF-16LE mit BOM, Kopfzeile in Decks deutscher Übersetzung.
 */

export type DeckExportFormat = 'json' | 'csv';

export interface BoardSnapshot {
  fields: Field[];
  rows: Row[];
}

export function readBoardSnapshot(ydoc: Y.Doc): BoardSnapshot {
  return {
    fields: dedupeBoardEntries(ydoc.getArray<Field>('fields').toJSON() as Field[]),
    rows: dedupeBoardEntries(ydoc.getArray<Row>('rows').toJSON() as Row[]),
  };
}

const NO_STATUS = 'Ohne Status';
const DEFAULT_LABEL_COLOR = '31CC7C';
const DECK_BOARD_COLOR = '0082c9';
const OWNER = 'gruenerator';

interface DeckColumn {
  id: number;
  title: string;
  rows: Row[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Lokale Zeit im ATOM-Format, das Decks Importer verlangt. */
function toAtom(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Fälligkeit `YYYY-MM-DD` → lokale Mitternacht als ATOM, sonst `null`. */
function dueToAtom(value: unknown): string | null {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return m ? toAtom(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

const unixSeconds = (iso: string | undefined, fallback: number) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? fallback : Math.floor(t / 1000);
};

function labelOptions(fields: Field[]): SelectOption[] {
  const options = fields.find((f) => f.id === FIELD_IDS.LABELS)?.typeOptions?.options;
  return Array.isArray(options) ? (options as SelectOption[]) : [];
}

const cellText = (row: Row, fieldId: string) => {
  const value = row.cells[fieldId];
  return typeof value === 'string' ? value : '';
};

const cellIds = (row: Row, fieldId: string) => {
  const value = row.cells[fieldId];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
};

/** Spalten in Board-Reihenfolge; Karten ohne bekannten Status landen in „Ohne Status". */
function columns(snapshot: BoardSnapshot): DeckColumn[] {
  const statuses = boardStatusOptions(snapshot.fields);
  const result: DeckColumn[] = statuses.map((s, i) => ({ id: i + 1, title: s.name, rows: [] }));
  const byStatus = new Map(statuses.map((s, i) => [s.id, result[i]]));
  let orphans: DeckColumn | null = null;
  for (const row of snapshot.rows) {
    const column = byStatus.get(cellText(row, FIELD_IDS.STATUS));
    if (column) {
      column.rows.push(row);
    } else {
      orphans ??= { id: result.length + 1, title: NO_STATUS, rows: [] };
      orphans.rows.push(row);
    }
  }
  return orphans ? [...result, orphans] : result;
}

export function boardToDeckJson(snapshot: BoardSnapshot, title: string, now = new Date()) {
  const boardId = 1;
  const nowSec = Math.floor(now.getTime() / 1000);
  const doneStatusId = getBoardDoneStatusId(snapshot.fields);
  const labels = labelOptions(snapshot.fields).map((option, i) => ({
    id: i + 1,
    title: option.name,
    color: /^#?[0-9a-f]{6}$/i.test(option.color)
      ? option.color.replace('#', '')
      : DEFAULT_LABEL_COLOR,
    boardId,
    cardId: null,
    lastModified: nowSec,
  }));
  const labelById = new Map(labelOptions(snapshot.fields).map((o, i) => [o.id, labels[i]]));

  let cardId = 0;
  const stacks = Object.fromEntries(
    columns(snapshot).map((column, order) => [
      String(column.id),
      {
        id: column.id,
        title: column.title,
        boardId,
        deletedAt: 0,
        lastModified: nowSec,
        order,
        cards: column.rows.map((row, cardOrder) => {
          const id = ++cardId;
          const isDone = !!doneStatusId && cellText(row, FIELD_IDS.STATUS) === doneStatusId;
          return {
            id,
            title: cellText(row, FIELD_IDS.TITLE),
            description: cellText(row, FIELD_IDS.DESCRIPTION),
            stackId: column.id,
            type: 'plain',
            lastModified: nowSec,
            lastEditor: null,
            createdAt: unixSeconds(row.createdAt, nowSec),
            labels: cellIds(row, FIELD_IDS.LABELS).flatMap((labelId) => {
              const label = labelById.get(labelId);
              return label ? [{ ...label, cardId: id }] : [];
            }),
            assignedUsers: [],
            attachments: [],
            attachmentCount: 0,
            owner: { primaryKey: OWNER, uid: OWNER, displayname: 'Grünerator', type: 0 },
            order: cardOrder,
            archived: !!row.archivedAt,
            // Wann eine Karte erledigt wurde, speichert das Board nicht; der
            // Exportzeitpunkt hält wenigstens den Haken in Deck.
            done: isDone ? toAtom(now) : null,
            duedate: dueToAtom(row.cells[FIELD_IDS.DUE_DATE]),
            notified: false,
            deletedAt: 0,
            commentsUnread: 0,
            commentsCount: 0,
          };
        }),
      },
    ])
  );

  return {
    boards: [
      {
        id: boardId,
        title,
        owner: OWNER,
        color: DECK_BOARD_COLOR,
        archived: false,
        labels,
        acl: [],
        permissions: [],
        users: [],
        stacks,
        activeSessions: [],
        deletedAt: 0,
        lastModified: nowSec,
        settings: [],
      },
    ],
  };
}

/** Decks Spalten, Kopfzeile aus Decks `l10n/de.js`. */
const CSV_HEADER = [
  'Titel der Karte',
  'Beschreibung',
  'Listenname',
  'Schlagworte',
  'Zugewiesene Benutzer',
  'Fälligkeitsdatum',
  'Erstellt',
  'Geändert',
];

const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;

export function boardToDeckCsv(snapshot: BoardSnapshot): string {
  const labelName = new Map(labelOptions(snapshot.fields).map((o) => [o.id, o.name]));
  const lines = [CSV_HEADER.map(quote).join('\t')];
  for (const column of columns(snapshot)) {
    for (const row of column.rows) {
      const created = Date.parse(row.createdAt);
      lines.push(
        [
          cellText(row, FIELD_IDS.TITLE),
          cellText(row, FIELD_IDS.DESCRIPTION),
          column.title,
          cellIds(row, FIELD_IDS.LABELS)
            .flatMap((id) => labelName.get(id) ?? [])
            .join(', '),
          parseAssignees(row.cells[FIELD_IDS.ASSIGNEE])
            .map((a) => a.name)
            .join(', '),
          dueToAtom(row.cells[FIELD_IDS.DUE_DATE]) ?? '',
          Number.isNaN(created) ? '' : new Date(created).toLocaleDateString('de-DE'),
          // Das Board führt keine Änderungszeit je Karte.
          '',
        ]
          .map(quote)
          .join('\t')
      );
    }
  }
  return lines.join('\r\n') + '\r\n';
}

/** UTF-16LE mit BOM, wie Deck die CSV schreibt (Excel erkennt so die Umlaute). */
export function encodeUtf16le(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xff;
    bytes[3 + i * 2] = code >>> 8;
  }
  return bytes;
}
