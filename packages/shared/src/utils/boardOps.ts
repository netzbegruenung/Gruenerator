/**
 * Board operations (`boardOpSchema` in `@gruenerator/contracts`) applied to a board's
 * JSON state — the logic behind Hocuspocus `POST /internal/board/:id/ops`.
 *
 * Pure: works on a copy and reports which entries changed, so the caller replaces only
 * those in the live Y.Doc. A refusal anywhere means nothing is written (Yjs has no
 * rollback). Known limit, the same as the web board's `updateField`: a field or row is
 * replaced as a whole, so a concurrent edit of the SAME field or card by an open board
 * between read and write is overwritten. The caller keeps read-apply-write inside one
 * transaction to keep that window as small as it gets.
 */
import { type BoardOp, type BoardOpRefusalCode, type BoardOpResult } from '@gruenerator/contracts';

import {
  addBoardStatusColumns,
  BOARD_COLUMN_COLORS,
  BOARD_FIELD_IDS,
  BOARD_STATUS_FIELD_ID,
  getBoardDoneStatusId,
  resolveBoardStatusId,
  type BoardRowJson,
} from './boardCards.js';

export interface BoardFieldJson extends Record<string, unknown> {
  id: string;
  typeOptions?: unknown;
}

export interface BoardDocJson {
  fields: BoardFieldJson[];
  rows: BoardRowJson[];
  views: unknown[];
}

export interface BoardOpsChanged {
  /** Indices into `fields` whose entry was replaced. */
  fields: number[];
  /** Ids of rows that were replaced or appended. */
  rows: string[];
  /** Ids of rows that were removed. */
  rowsRemoved: string[];
  /** The whole views array changed. */
  views: boolean;
}

export type BoardOpsResult =
  | { ok: true; state: BoardDocJson; changed: BoardOpsChanged; results: BoardOpResult[] }
  | { ok: false; code: BoardOpRefusalCode; refusal: string; opIndex: number };

class Refusal extends Error {
  constructor(
    readonly code: BoardOpRefusalCode,
    readonly refusal: string
  ) {
    super(refusal);
  }
}

interface ColumnOption {
  id: string;
  name: string;
  color?: string;
  isDone?: boolean;
}

function isColumnColor(color: string): boolean {
  return (BOARD_COLUMN_COLORS as readonly string[]).includes(color);
}

type RowWithOrigin = BoardRowJson & { statusBeforeDone?: string; archivedAt?: string };

const BOARD_TITLE_FIELD_ID = BOARD_FIELD_IDS.TITLE;

/** `withStatus` of the web board: remember the origin when a card enters done. */
function withStatus(
  row: RowWithOrigin,
  from: string,
  to: string,
  doneId: string | null
): RowWithOrigin {
  const next: RowWithOrigin = { ...row, cells: { ...row.cells, [BOARD_STATUS_FIELD_ID]: to } };
  if (doneId && to === doneId) next.statusBeforeDone = from;
  else delete next.statusBeforeDone;
  return next;
}

export function applyBoardOps(
  input: BoardDocJson,
  ops: readonly BoardOp[],
  ctx: { userId: string; now: string }
): BoardOpsResult {
  const state = structuredClone(input);
  const changedFields = new Set<number>();
  const changedRows = new Set<string>();
  const removedRows = new Set<string>();
  const results: BoardOpResult[] = [];

  const findCard = (cardId: string) => {
    const index = state.rows.findIndex((r) => r.id === cardId);
    const row = state.rows[index] as RowWithOrigin | undefined;
    if (!row) {
      throw new Refusal(
        'unknown_card',
        `Die Karte „${cardId}" gibt es auf diesem Board nicht. Hol die Id mit get_cards.`
      );
    }
    const title = row.cells[BOARD_TITLE_FIELD_ID];
    return {
      index,
      row,
      title: typeof title === 'string' && title.trim() ? title.trim() : '(ohne Titel)',
    };
  };
  const replaceRow = (index: number, row: RowWithOrigin) => {
    state.rows[index] = row;
    changedRows.add(row.id);
  };

  const replaceField = (index: number, field: BoardFieldJson) => {
    state.fields[index] = field;
    changedFields.add(index);
  };

  /** The status field's options as written, and a way to replace them. */
  const statusColumns = () => {
    const index = state.fields.findIndex((f) => f.id === BOARD_STATUS_FIELD_ID);
    if (index === -1) throw new Refusal('invalid', 'Dieses Board hat keine Status-Spalten.');
    const field = state.fields[index] as BoardFieldJson;
    const typeOptions = (field.typeOptions ?? {}) as Record<string, unknown>;
    const raw = typeOptions['options'];
    const options = (Array.isArray(raw) ? raw : []) as ColumnOption[];
    return {
      options,
      write: (next: ColumnOption[]) =>
        replaceField(index, { ...field, typeOptions: { ...typeOptions, options: next } }),
    };
  };

  const resolveColumn = (ref: string): ColumnOption => {
    const id = resolveBoardStatusId(state.fields, ref);
    const option = id ? statusColumns().options.find((o) => o.id === id) : null;
    if (!option) throw new Refusal('unknown_column', `Die Spalte „${ref}" gibt es nicht.`);
    return option;
  };

  for (const [opIndex, op] of ops.entries()) {
    try {
      switch (op.op) {
        case 'add_column': {
          const added = addBoardStatusColumns(state.fields, [op.name]);
          if (!added) throw new Refusal('invalid', 'Dieses Board hat keine Status-Spalten.');
          const column = added.added[0];
          if (!column) {
            results.push({ op: op.op, note: `Spalte „${op.name}" gibt es schon.` });
            break;
          }
          replaceField(added.index, added.field);
          results.push({ op: op.op, note: `Spalte „${column.name}" angelegt.`, id: column.id });
          break;
        }
        case 'update_column': {
          const target = resolveColumn(op.column);
          if (op.color !== undefined && !isColumnColor(op.color)) {
            throw new Refusal(
              'invalid',
              `Die Farbe „${op.color}" gibt es nicht. Möglich: ${BOARD_COLUMN_COLORS.join(', ')}.`
            );
          }
          const { options, write } = statusColumns();
          const newName = op.name?.trim();
          if (
            newName &&
            options.some(
              (o) => o.id !== target.id && o.name.trim().toLowerCase() === newName.toLowerCase()
            )
          ) {
            throw new Refusal('invalid', `Eine Spalte „${newName}" gibt es schon.`);
          }
          write(
            options.map((o) =>
              o.id === target.id
                ? {
                    ...o,
                    ...(newName ? { name: newName } : {}),
                    ...(op.color !== undefined ? { color: op.color } : {}),
                  }
                : o
            )
          );
          results.push({
            op: op.op,
            note: `Spalte „${newName ?? target.name}" geändert.`,
            id: target.id,
          });
          break;
        }
        case 'move_column': {
          const target = resolveColumn(op.column);
          const { options, write } = statusColumns();
          const rest = options.filter((o) => o.id !== target.id);
          const position = Math.max(0, Math.min(op.position, rest.length));
          write([...rest.slice(0, position), target, ...rest.slice(position)]);
          results.push({
            op: op.op,
            note: `Spalte „${target.name}" an Position ${position + 1} verschoben.`,
            id: target.id,
          });
          break;
        }
        case 'set_done_column': {
          const doneId = op.column === null ? null : resolveColumn(op.column).id;
          const { options, write } = statusColumns();
          // `setDoneOption` in the web board: exactly one `true`, every other `false`.
          write(options.map((o) => ({ ...o, isDone: o.id === doneId })));
          const name = options.find((o) => o.id === doneId)?.name;
          results.push({
            op: op.op,
            note: name ? `„${name}" ist jetzt die Erledigt-Spalte.` : 'Keine Erledigt-Spalte mehr.',
            ...(doneId ? { id: doneId } : {}),
          });
          break;
        }
        case 'archive_card': {
          const { index, row, title } = findCard(op.cardId);
          replaceRow(index, { ...row, archivedAt: ctx.now });
          results.push({ op: op.op, note: `Karte „${title}" archiviert.`, id: row.id });
          break;
        }
        case 'restore_card': {
          const { index, row, title } = findCard(op.cardId);
          const { archivedAt: _archived, ...rest } = row;
          replaceRow(index, rest);
          results.push({ op: op.op, note: `Karte „${title}" wiederhergestellt.`, id: row.id });
          break;
        }
        case 'delete_card': {
          const { index, row, title } = findCard(op.cardId);
          state.rows.splice(index, 1);
          changedRows.delete(row.id);
          removedRows.add(row.id);
          results.push({ op: op.op, note: `Karte „${title}" gelöscht.`, id: row.id });
          break;
        }
        case 'delete_column': {
          const target = resolveColumn(op.column);
          const cards = state.rows.filter((r) => r.cells[BOARD_STATUS_FIELD_ID] === target.id);
          let moveTo: ColumnOption | null = null;
          if (cards.length > 0) {
            if (!op.moveCardsTo) {
              throw new Refusal(
                'not_empty',
                `In „${target.name}" ${cards.length === 1 ? 'liegt 1 Karte' : `liegen ${cards.length} Karten`}. Sag, in welche Spalte sie sollen (moveCardsTo).`
              );
            }
            moveTo = resolveColumn(op.moveCardsTo);
            if (moveTo.id === target.id) {
              throw new Refusal(
                'invalid',
                'Die Karten können nicht in die gelöschte Spalte wandern.'
              );
            }
          }
          const { options, write } = statusColumns();
          const wasDone = getBoardDoneStatusId(state.fields) === target.id;
          const rest = options.filter((o) => o.id !== target.id);
          // Deleting the done column leaves none: unmark the rest, so no legacy name
          // ("Erledigt") silently takes over (`getBoardDoneStatusId` reads `isDone: false`).
          write(wasDone ? rest.map((o) => ({ ...o, isDone: false })) : rest);
          if (moveTo) {
            const doneId = getBoardDoneStatusId(state.fields);
            for (const row of cards) {
              const index = state.rows.indexOf(row);
              state.rows[index] = withStatus(row, target.id, moveTo.id, doneId);
              changedRows.add(row.id);
            }
          }
          results.push({
            op: op.op,
            note: moveTo
              ? `Spalte „${target.name}" gelöscht, ${cards.length} Karte(n) nach „${moveTo.name}" verschoben.`
              : `Spalte „${target.name}" gelöscht.`,
            id: target.id,
          });
          break;
        }
      }
    } catch (err) {
      if (err instanceof Refusal) {
        return { ok: false, code: err.code, refusal: err.refusal, opIndex };
      }
      throw err;
    }
  }

  return {
    ok: true,
    state,
    changed: {
      fields: [...changedFields].sort((a, b) => a - b),
      rows: [...changedRows],
      rowsRemoved: [...removedRows],
      views: false,
    },
    results,
  };
}
