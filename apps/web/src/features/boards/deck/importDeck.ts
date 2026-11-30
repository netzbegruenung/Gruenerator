import { getBoardDoneStatusId } from '@gruenerator/shared/utils';
import { z } from 'zod';

import { FIELD_IDS, serializeAssignees, type Field, type Row, type SelectOption } from '../types';
import {
  COLUMN_COLORS,
  DEFAULT_FIELDS,
  DEFAULT_KANBAN_VIEW,
  createDefaultRow,
} from '../utils/boardDefaults';

import type { BoardInitialStructure } from '../hooks/useBoardState';

/**
 * Nextcloud-Deck-Export → Grünerator-Board.
 *
 * Gelesen wird die Datei aus Deck „Board exportieren" (`{ boards: [...] }`, Stacks
 * als Objekt nach Id) und ein einzelnes Board aus der Deck-REST-API (Stacks als
 * Liste). Nur die Felder, die das Board abbilden kann, sind im Schema; alles
 * andere (ACL, ETags, Sessions) wird ignoriert.
 *
 * Nicht übernommen: Kommentare und Anhänge (stehen nicht im Export, nur ihre
 * Anzahl) sowie die Freigaben — Nextcloud-Konten sind keine Grünerator-Profile.
 * Zuständige kommen deshalb als Namen ohne Profil-Id an.
 */

const deckLabelSchema = z.object({
  id: z.number(),
  title: z.string(),
  color: z.string().nullish(),
});

const deckParticipantSchema = z.union([
  z.string(),
  z.object({ uid: z.string().nullish(), displayname: z.string().nullish() }),
]);

const deckCardSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullish(),
  order: z.number().nullish(),
  archived: z.boolean().nullish(),
  done: z.string().nullish(),
  duedate: z.string().nullish(),
  deletedAt: z.number().nullish(),
  createdAt: z.number().nullish(),
  labels: z.array(deckLabelSchema).nullish(),
  assignedUsers: z.array(z.object({ participant: deckParticipantSchema })).nullish(),
});

const deckStackSchema = z.object({
  id: z.number(),
  title: z.string(),
  order: z.number().nullish(),
  deletedAt: z.number().nullish(),
  cards: z.array(deckCardSchema).nullish(),
});

const deckBoardSchema = z.object({
  id: z.number().nullish(),
  title: z.string(),
  labels: z.array(deckLabelSchema).nullish(),
  stacks: z.union([z.array(deckStackSchema), z.record(z.string(), deckStackSchema)]),
});

const deckFileSchema = z.union([
  z.object({ boards: z.array(deckBoardSchema).min(1) }),
  deckBoardSchema,
]);

type DeckBoard = z.infer<typeof deckBoardSchema>;
type DeckCard = z.infer<typeof deckCardSchema>;

export interface ImportedDeckBoard {
  /** Schlüssel für die Auswahlliste: Deck-Id, sonst die Position in der Datei. */
  key: string;
  title: string;
  structure: BoardInitialStructure;
  /** Karten im Board, archivierte mitgezählt. */
  cardCount: number;
}

export class DeckImportError extends Error {}

const DONE_COLUMN_ID = 'status-deck-done';

/** `JSON.parse`-Ergebnis einer Deck-Exportdatei → ein Eintrag je Board. */
export function parseNextcloudDeckExport(raw: unknown, createdBy: string): ImportedDeckBoard[] {
  const parsed = deckFileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new DeckImportError('Die Datei ist kein Nextcloud-Deck-Export.');
  }
  const boards = 'boards' in parsed.data ? parsed.data.boards : [parsed.data];
  return boards.map((board, i) => ({
    key: String(board.id ?? `pos-${i}`),
    ...convertBoard(board, createdBy),
  }));
}

const notDeleted = (item: { deletedAt?: number | null }) => !item.deletedAt;
const byOrder = (
  a: { order?: number | null; id: number },
  b: { order?: number | null; id: number }
) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id;

function deckColor(color: string | null | undefined, fallback: string): string {
  return color && /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : fallback;
}

/** Deck speichert Fälligkeit als Zeitpunkt; das Board als lokalen Tag `YYYY-MM-DD`. */
function toLocalDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function assigneeNames(card: DeckCard): string[] {
  return (card.assignedUsers ?? []).flatMap(({ participant }) => {
    const name =
      typeof participant === 'string' ? participant : participant.displayname || participant.uid;
    return name ? [name] : [];
  });
}

function convertBoard(board: DeckBoard, createdBy: string): Omit<ImportedDeckBoard, 'key'> {
  const stacks = (Array.isArray(board.stacks) ? board.stacks : Object.values(board.stacks))
    .filter(notDeleted)
    .sort(byOrder);

  const statusOptions: SelectOption[] = stacks.map((stack, i) => ({
    id: `status-deck-${stack.id}`,
    name: stack.title,
    color: COLUMN_COLORS[(i % (COLUMN_COLORS.length - 1)) + 1],
  }));

  const labelOptions: SelectOption[] = (board.labels ?? []).map((label, i) => ({
    id: `label-deck-${label.id}`,
    name: label.title,
    color: deckColor(label.color, COLUMN_COLORS[(i % (COLUMN_COLORS.length - 1)) + 1]),
  }));
  const labelIdByDeckId = new Map((board.labels ?? []).map((l) => [l.id, `label-deck-${l.id}`]));

  const withOptions = (status: SelectOption[]): Field[] =>
    DEFAULT_FIELDS.map((field) => {
      if (field.id === FIELD_IDS.STATUS)
        return { ...field, typeOptions: { ...field.typeOptions, options: status } };
      if (field.id === FIELD_IDS.LABELS)
        return { ...field, typeOptions: { ...field.typeOptions, options: labelOptions } };
      return field;
    });

  const cards = stacks.flatMap((stack) =>
    (stack.cards ?? [])
      .filter(notDeleted)
      .sort(byOrder)
      .map((card) => ({ stack, card }))
  );

  // Deck hakt Karten einzeln ab, das Board über eine Erledigt-Spalte. Heißt ein
  // Stack schon so („Erledigt", „Done" …), landet sie dort; sonst kommt eine dazu.
  let doneStatusId = getBoardDoneStatusId(withOptions(statusOptions));
  if (!doneStatusId && cards.some(({ card }) => card.done)) {
    statusOptions.push({
      id: DONE_COLUMN_ID,
      name: 'Erledigt',
      color: COLUMN_COLORS[1],
      isDone: true,
    });
    doneStatusId = DONE_COLUMN_ID;
  }
  const fields = withOptions(statusOptions);

  const rows: Row[] = cards.map(({ stack, card }) => {
    const stackStatus = `status-deck-${stack.id}`;
    const isDone = !!card.done && !!doneStatusId && doneStatusId !== stackStatus;
    const base = createDefaultRow(isDone ? (doneStatusId as string) : stackStatus, createdBy);
    const labels = (card.labels ?? []).flatMap((l) => {
      const id = labelIdByDeckId.get(l.id);
      return id ? [id] : [];
    });
    return {
      ...base,
      id: `row-deck-${card.id}`,
      ...(card.createdAt ? { createdAt: new Date(card.createdAt * 1000).toISOString() } : {}),
      ...(card.archived ? { archivedAt: new Date().toISOString() } : {}),
      ...(isDone ? { statusBeforeDone: stackStatus } : {}),
      cells: {
        ...base.cells,
        [FIELD_IDS.TITLE]: card.title,
        [FIELD_IDS.DESCRIPTION]: card.description ?? '',
        [FIELD_IDS.DUE_DATE]: toLocalDay(card.duedate),
        [FIELD_IDS.LABELS]: labels,
        [FIELD_IDS.ASSIGNEE]: serializeAssignees(
          assigneeNames(card).map((name) => ({ id: '', name, avatarRobotId: 1 }))
        ),
      },
    };
  });

  return {
    title: board.title.trim() || 'Importiertes Board',
    structure: { fields, rows, views: [DEFAULT_KANBAN_VIEW] },
    cardCount: rows.length,
  };
}
