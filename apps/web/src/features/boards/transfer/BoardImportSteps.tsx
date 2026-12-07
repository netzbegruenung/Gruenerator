import { Button, Input, useAnnouncement } from '@gruenerator/ui';
import { useMemo, type ReactNode } from 'react';

import { FIELD_IDS } from '../types';

import { BoardImportError, type ImportedBoard } from './buildBoard';
import { TABLE_ROLES, tableToBoard, type ImportTable, type TableMapping } from './importTable';

const selectCls =
  'h-10 w-full rounded-sm border-0 bg-input-bg px-sm text-sm text-input-text outline-none transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50';

export interface TableStep {
  table: ImportTable;
  title: string;
  mapping: TableMapping;
}

/** Eine Datei mit mehreren Boards (Deck-Export): eins auswählen. */
export function BoardChoiceList({
  boards,
  disabled,
  onPick,
}: {
  boards: ImportedBoard[];
  disabled: boolean;
  onPick: (board: ImportedBoard) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-grey-500">Die Datei enthält mehrere Boards. Welches?</p>
      {boards.map((board) => (
        <button
          key={board.key}
          type="button"
          disabled={disabled}
          onClick={() => onPick(board)}
          className="flex items-center justify-between rounded-md border border-grey-200 px-3 py-2 text-left text-sm hover:bg-grey-50 disabled:opacity-60 dark:border-grey-700 dark:hover:bg-grey-800"
        >
          <span className="truncate font-medium">{board.title}</span>
          <span className="ml-3 shrink-0 text-xs text-grey-500">{board.cardCount} Karten</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Spaltenzuordnung einer Tabelle, bevor daraus ein Board wird. Vorschau und
 * Board entstehen aus derselben Umwandlung — was die Zeile ankündigt, ist genau
 * das, was „Board anlegen" schreibt.
 */
export function BoardTableMapping({
  step,
  userId,
  busy,
  onChange,
  onCreate,
  secondaryAction,
}: {
  step: TableStep;
  userId: string;
  busy: boolean;
  onChange: (step: TableStep) => void;
  onCreate: (board: ImportedBoard) => void;
  /** Links neben „Board anlegen", z. B. „Als Tabelle importieren". */
  secondaryAction?: ReactNode;
}) {
  const preview = useMemo(() => {
    try {
      const board = tableToBoard(step.table, step.mapping, step.title, userId);
      const status = board.structure.fields.find((f) => f.id === FIELD_IDS.STATUS);
      const columnCount = (status?.typeOptions.options as unknown[] | undefined)?.length ?? 0;
      return { board, text: `${board.cardCount} Karten in ${columnCount} Spalten` };
    } catch (err) {
      return { board: null, text: err instanceof BoardImportError ? err.message : '' };
    }
  }, [step, userId]);
  useAnnouncement(preview.text, 'polite');

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (preview.board) onCreate(preview.board);
      }}
    >
      <label className="flex flex-col gap-xs text-sm font-medium">
        Name des Boards
        <Input value={step.title} onChange={(e) => onChange({ ...step, title: e.target.value })} />
      </label>
      <p className="text-sm text-grey-500">
        Welche Tabellenspalte gehört wohin? Vorbelegt nach den Spaltennamen.
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TABLE_ROLES.map((role) => (
          <label key={role.id} className="flex flex-col gap-xs text-sm font-medium">
            {role.label}
            <select
              className={selectCls}
              value={step.mapping[role.id] ?? ''}
              onChange={(e) =>
                onChange({
                  ...step,
                  mapping: {
                    ...step.mapping,
                    [role.id]: e.target.value === '' ? null : Number(e.target.value),
                  },
                })
              }
            >
              <option value="">— nicht übernehmen —</option>
              {step.table.headers.map((header, i) => (
                // Die Kopfzeile ist fest und darf doppelte Namen haben; der Index ist ihr Schlüssel.
                // eslint-disable-next-line react/no-array-index-key
                <option key={i} value={i}>
                  {header || `Spalte ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="text-sm text-grey-500">{preview.text}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {secondaryAction}
        <Button type="submit" disabled={busy || !preview.board}>
          {busy ? 'Wird importiert…' : 'Board anlegen'}
        </Button>
      </div>
    </form>
  );
}
