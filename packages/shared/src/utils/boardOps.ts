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

import { addBoardStatusColumns, type BoardRowJson } from './boardCards.js';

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

export function applyBoardOps(
  input: BoardDocJson,
  ops: readonly BoardOp[],
  _ctx: { userId: string; now: string }
): BoardOpsResult {
  const state = structuredClone(input);
  const changedFields = new Set<number>();
  const results: BoardOpResult[] = [];

  const replaceField = (index: number, field: BoardFieldJson) => {
    state.fields[index] = field;
    changedFields.add(index);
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
      rows: [],
      rowsRemoved: [],
      views: false,
    },
    results,
  };
}
