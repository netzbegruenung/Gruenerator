/**
 * Board operations (`boardOpSchema` in `@gruenerator/contracts`) applied to a board's
 * JSON state — the logic behind Hocuspocus `POST /internal/board/:id/ops`.
 *
 * Pure: works on a copy and reports which entries changed, so the caller replaces only
 * those in the live Y.Doc. A refusal anywhere means nothing is written (Yjs has no
 * rollback). A field or row is replaced as a whole (`delete` + `insert`), like the web
 * board does. When an open board replaces the SAME field or card concurrently, Yjs keeps
 * BOTH inserts — two entries with one id, not last-writer-wins (#6681). Readers therefore
 * keep only the first entry per id (`dedupeBoardEntries`), and writers replace every
 * entry with that id (`replaceBoardEntry`), so the next write heals the board. The
 * concurrent edit that lost stays lost.
 */
import {
  type BoardOp,
  type BoardOpRefusalCode,
  type BoardOpResult,
  type ViewLayout,
} from '@gruenerator/contracts';

import {
  addBoardStatusColumns,
  BOARD_COLUMN_COLORS,
  BOARD_FIELD_IDS,
  BOARD_LABEL_COLORS,
  boardOptionSlug,
  parseBoardChecklists,
  parseBoardLinkedDocs,
  type BoardChecklistGroup,
  BOARD_STATUS_FIELD_ID,
  getBoardDoneStatusId,
  resolveBoardStatusId,
  type BoardRowJson,
  withExplicitBoardDone,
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
  /** Indices into `fields` whose entry was replaced; an index at the end is an appended field. */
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

/** Default view names, as `VIEW_NAMES` in the web board. */
const VIEW_NAMES: Record<ViewLayout, string> = {
  kanban: 'Kanban',
  table: 'Tabelle',
  list: 'Liste',
  calendar: 'Kalender',
  gantt: 'Gantt',
};

function rand5(): string {
  return Math.random().toString(36).slice(2, 7);
}

/** Ids for checklists and their items, in the web's shape (`rid` in `CardChecklists.tsx`). */
function itemId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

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
  let viewsChanged = false;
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
  const writeChecklists = (index: number, row: RowWithOrigin, groups: BoardChecklistGroup[]) =>
    replaceRow(index, {
      ...row,
      cells: { ...row.cells, [BOARD_FIELD_IDS.CHECKLIST]: JSON.stringify(groups) },
    });
  const writeLinkedDocs = (index: number, row: RowWithOrigin, docs: unknown[]) =>
    replaceRow(index, {
      ...row,
      cells: { ...row.cells, [BOARD_FIELD_IDS.LINKED_DOCS]: JSON.stringify(docs) },
    });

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
        case 'add_field': {
          const wanted = op.name.toLowerCase();
          if (state.fields.some((f) => String(f['name'] ?? '').toLowerCase() === wanted)) {
            results.push({ op: op.op, note: `Feld „${op.name}" gibt es schon.` });
            break;
          }
          const isSelect = op.fieldType === 'singleSelect' || op.fieldType === 'multiSelect';
          const options = (op.options ?? []).map((optionName, i) => ({
            id: `opt-${boardOptionSlug(optionName)}-${rand5()}`,
            name: optionName,
            color: BOARD_LABEL_COLORS[i % BOARD_LABEL_COLORS.length],
          }));
          const order = state.fields.reduce(
            (max, f) => Math.max(max, typeof f['order'] === 'number' ? f['order'] : 0),
            0
          );
          const field: BoardFieldJson = {
            id: `field-${boardOptionSlug(op.name)}-${rand5()}`,
            name: op.name,
            type: op.fieldType,
            typeOptions: isSelect ? { options } : {},
            order: order + 1,
          };
          replaceField(state.fields.length, field);
          results.push({ op: op.op, note: `Feld „${op.name}" angelegt.`, id: field.id });
          break;
        }
        case 'add_view': {
          const viewName = op.name ?? VIEW_NAMES[op.layout];
          const view = {
            id: `view-${op.layout}-${Date.now()}-${rand5()}`,
            name: viewName,
            layout: op.layout,
            ...(op.layout === 'kanban' || op.layout === 'list'
              ? { groupByFieldId: BOARD_STATUS_FIELD_ID }
              : {}),
            ...(op.layout === 'calendar' || op.layout === 'gantt'
              ? { dateFieldId: BOARD_FIELD_IDS.DUE_DATE }
              : {}),
            filters: [],
            sorts: [],
            fieldSettings: state.fields.map((f) => ({ fieldId: f.id, visible: true })),
          };
          state.views.push(view);
          viewsChanged = true;
          results.push({ op: op.op, note: `Ansicht „${viewName}" angelegt.`, id: view.id });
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
          // A legacy done column is known only by its name: freeze the answer before the
          // rename, or "Erledigt" → "Abgeschlossen ✓" loses it and "Fertig" steals it (#6680).
          write(
            (newName ? withExplicitBoardDone(options) : options).map((o) =>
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
        case 'set_labels': {
          const { index, row, title } = findCard(op.cardId);
          const fieldIndex = state.fields.findIndex((f) => f.id === BOARD_FIELD_IDS.LABELS);
          if (fieldIndex === -1) throw new Refusal('invalid', 'Dieses Board hat keine Labels.');
          const field = state.fields[fieldIndex] as BoardFieldJson;
          const typeOptions = (field.typeOptions ?? {}) as Record<string, unknown>;
          const rawOptions = typeOptions['options'];
          const options = (Array.isArray(rawOptions) ? rawOptions : []) as ColumnOption[];
          const ids: string[] = [];
          let created = false;
          for (const raw of op.labels) {
            const name = raw.trim();
            if (!name) continue;
            const lc = name.toLowerCase();
            const existing = options.find(
              (o) => o.id === name || o.name.trim().toLowerCase() === lc
            );
            if (existing) {
              ids.push(existing.id);
            } else if (op.mode !== 'remove') {
              const option = {
                id: `label-${boardOptionSlug(name)}-${Math.random().toString(36).slice(2, 7)}`,
                name,
                color: BOARD_LABEL_COLORS[options.length % BOARD_LABEL_COLORS.length] as string,
              };
              options.push(option);
              ids.push(option.id);
              created = true;
            }
          }
          if (created) {
            replaceField(fieldIndex, { ...field, typeOptions: { ...typeOptions, options } });
          }
          const rawCell = row.cells[BOARD_FIELD_IDS.LABELS];
          const current = Array.isArray(rawCell)
            ? rawCell.filter((v): v is string => typeof v === 'string')
            : [];
          const next =
            op.mode === 'replace'
              ? [...new Set(ids)]
              : op.mode === 'remove'
                ? current.filter((id) => !ids.includes(id))
                : [...new Set([...current, ...ids])];
          replaceRow(index, { ...row, cells: { ...row.cells, [BOARD_FIELD_IDS.LABELS]: next } });
          const names = next.map((id) => options.find((o) => o.id === id)?.name ?? id);
          results.push({
            op: op.op,
            note: names.length
              ? `Labels von „${title}": ${names.join(', ')}.`
              : `„${title}" hat keine Labels mehr.`,
            id: row.id,
          });
          break;
        }
        case 'add_checklist_item': {
          const { index, row, title } = findCard(op.cardId);
          const groups = parseBoardChecklists(row.cells[BOARD_FIELD_IDS.CHECKLIST]);
          // Without a name, the item goes to the card's first checklist; a new one is
          // „Checkliste".
          const wanted = op.checklist?.trim().toLowerCase();
          let group = wanted
            ? groups.find((g) => g.title.trim().toLowerCase() === wanted)
            : groups[0];
          if (!group) {
            group = { id: itemId('cl'), title: op.checklist?.trim() || 'Checkliste', items: [] };
            groups.push(group);
          }
          const item = { id: itemId('cli'), text: op.text.trim(), done: false };
          group.items = [...group.items, item];
          writeChecklists(index, row, groups);
          results.push({
            op: op.op,
            note: `„${item.text}" auf die Checkliste „${group.title}" von „${title}" gesetzt.`,
            id: item.id,
          });
          break;
        }
        case 'set_checklist_item': {
          const { index, row, title } = findCard(op.cardId);
          const groups = parseBoardChecklists(row.cells[BOARD_FIELD_IDS.CHECKLIST]);
          const group = groups.find((g) => g.items.some((i) => i.id === op.itemId));
          if (!group) {
            throw new Refusal(
              'invalid',
              `Den Checklisten-Punkt „${op.itemId}" gibt es auf „${title}" nicht. Hol die Ids mit get_card.`
            );
          }
          group.items = group.items.map((item) => {
            if (item.id !== op.itemId) return item;
            const text = op.text?.trim() || item.text;
            if (op.done === true && !item.done) {
              return { ...item, text, done: true, doneBy: ctx.userId, doneAt: ctx.now };
            }
            // Unchecked as in `CardChecklists.tsx`: who and when go, so does the assignee.
            if (op.done === false) return { id: item.id, text, done: false };
            return { ...item, text };
          });
          writeChecklists(index, row, groups);
          const item = group.items.find((i) => i.id === op.itemId);
          results.push({
            op: op.op,
            note: `Checklisten-Punkt „${item?.text}" ${item?.done ? 'abgehakt' : 'offen'}.`,
            id: op.itemId,
          });
          break;
        }
        case 'link_document': {
          const { index, row, title } = findCard(op.cardId);
          const docs = parseBoardLinkedDocs(row.cells[BOARD_FIELD_IDS.LINKED_DOCS]);
          if (docs.some((d) => d.id === op.documentId)) {
            results.push({ op: op.op, note: `„${op.title}" ist schon mit „${title}" verknüpft.` });
            break;
          }
          writeLinkedDocs(index, row, [...docs, { id: op.documentId, title: op.title }]);
          results.push({ op: op.op, note: `„${op.title}" mit „${title}" verknüpft.` });
          break;
        }
        case 'unlink_document': {
          const { index, row, title } = findCard(op.cardId);
          const docs = parseBoardLinkedDocs(row.cells[BOARD_FIELD_IDS.LINKED_DOCS]);
          const doc = docs.find((d) => d.id === op.documentId);
          if (!doc) {
            results.push({ op: op.op, note: `Das Dokument war nicht mit „${title}" verknüpft.` });
            break;
          }
          writeLinkedDocs(
            index,
            row,
            docs.filter((d) => d.id !== op.documentId)
          );
          results.push({ op: op.op, note: `„${doc.title}" von „${title}" gelöst.` });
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
      views: viewsChanged,
    },
    results,
  };
}
