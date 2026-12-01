import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  UploadZone,
} from '@gruenerator/ui';
import { useCallback, useMemo, useState } from 'react';
import { FiTrello } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { useBoardsTyped } from '../../../hooks/useBoardsTyped';
import { useAuthStore } from '../../../stores/authStore';
import { FIELD_IDS } from '../types';

import { BoardImportError, type ImportedBoard } from './buildBoard';
import { readImportFile } from './importFile';
import {
  TABLE_ROLES,
  guessMapping,
  tableToBoard,
  type ImportTable,
  type TableMapping,
  type TableRole,
} from './importTable';

interface BoardImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Läuft nach dem Anlegen, vor der Navigation — z. B. um die Einstellungen zu schließen. */
  onImported?: () => void;
}

const ACCEPTED_TYPES = {
  'application/json': ['.json'],
  'text/csv': ['.csv'],
  'text/tab-separated-values': ['.tsv'],
  'text/plain': ['.txt'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.oasis.opendocument.spreadsheet': ['.ods'],
} as const;

const selectCls =
  'h-10 w-full rounded-sm border-0 bg-input-bg px-sm text-sm text-input-text outline-none transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50';

interface TableStep {
  table: ImportTable;
  title: string;
  mapping: TableMapping;
}

/**
 * Importiert ein Board aus Trello, Nextcloud Deck, Wekan (JSON) oder einer
 * Tabelle (CSV/Excel). Die Datei wird im Browser gelesen und umgewandelt;
 * angelegt wird ein leeres Board, dessen Struktur wie bei Vorlagen und
 * Duplikaten über `location.state` ins Yjs-Dokument kommt (`useBoardState`).
 * Kein eigener Endpoint, die Datei verlässt den Browser nicht.
 */
export default function BoardImportDialog({
  open,
  onOpenChange,
  onImported,
}: BoardImportDialogProps) {
  const navigate = useNavigate();
  const userId = String(useAuthStore((s) => s.user?.id) ?? '');
  const { createBoard } = useBoardsTyped({ enabled: false });
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<ImportedBoard[] | null>(null);
  const [tableStep, setTableStep] = useState<TableStep | null>(null);

  const reset = useCallback(() => {
    setChoices(null);
    setTableStep(null);
    setError(null);
  }, []);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) reset();
      onOpenChange(next);
    },
    [onOpenChange, reset]
  );

  const importBoard = useCallback(
    async (board: ImportedBoard) => {
      setIsImporting(true);
      setError(null);
      try {
        const created = await createBoard.mutateAsync({ title: board.title, boardType: 'kanban' });
        handleOpenChange(false);
        onImported?.();
        void navigate(`/boards/${created.id}`, {
          state: { generatedStructure: board.structure },
        });
      } catch {
        setError('Das Board konnte nicht angelegt werden.');
      } finally {
        setIsImporting(false);
      }
    },
    [createBoard, handleOpenChange, navigate, onImported]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setError(null);
      try {
        const result = await readImportFile(file, userId);
        if (result.kind === 'table') {
          setTableStep({
            table: result.table,
            title: result.title,
            mapping: guessMapping(result.table.headers),
          });
        } else if (result.boards.length === 1) {
          await importBoard(result.boards[0]);
        } else {
          setChoices(result.boards);
        }
      } catch (err) {
        setError(
          err instanceof BoardImportError ? err.message : 'Die Datei konnte nicht gelesen werden.'
        );
      }
    },
    [importBoard, userId]
  );

  // Vorschau und Board entstehen aus derselben Umwandlung — was die Zeile
  // ankündigt, ist genau das, was „Board anlegen" schreibt.
  const tablePreview = useMemo(() => {
    if (!tableStep) return null;
    try {
      const board = tableToBoard(tableStep.table, tableStep.mapping, tableStep.title, userId);
      const status = board.structure.fields.find((f) => f.id === FIELD_IDS.STATUS);
      const columnCount = (status?.typeOptions.options as unknown[] | undefined)?.length ?? 0;
      return { board, text: `${board.cardCount} Karten in ${columnCount} Spalten` };
    } catch (err) {
      return { board: null, text: err instanceof BoardImportError ? err.message : '' };
    }
  }, [tableStep, userId]);

  const setRole = (role: TableRole, value: string) =>
    setTableStep((step) =>
      step
        ? { ...step, mapping: { ...step.mapping, [role]: value === '' ? null : Number(value) } }
        : step
    );

  return (
    <Dialog open={open} onOpenChange={isImporting ? undefined : handleOpenChange}>
      <DialogContent className="max-w-[34rem]">
        <DialogHeader>
          <DialogTitle>Board importieren</DialogTitle>
        </DialogHeader>

        <div className="mt-2">
          {tableStep ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (tablePreview?.board) void importBoard(tablePreview.board);
              }}
            >
              <label className="flex flex-col gap-xs text-sm font-medium">
                Name des Boards
                <Input
                  value={tableStep.title}
                  onChange={(e) =>
                    setTableStep((step) => (step ? { ...step, title: e.target.value } : step))
                  }
                />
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
                      value={tableStep.mapping[role.id] ?? ''}
                      onChange={(e) => setRole(role.id, e.target.value)}
                    >
                      <option value="">— nicht übernehmen —</option>
                      {tableStep.table.headers.map((header, i) => (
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
              <p className="text-sm text-grey-500" aria-live="polite">
                {tablePreview?.text}
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" disabled={isImporting} onClick={reset}>
                  Andere Datei
                </Button>
                <Button type="submit" disabled={isImporting || !tablePreview?.board}>
                  {isImporting ? 'Wird importiert…' : 'Board anlegen'}
                </Button>
              </div>
            </form>
          ) : choices ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-grey-500">Die Datei enthält mehrere Boards. Welches?</p>
              {choices.map((board) => (
                <button
                  key={board.key}
                  type="button"
                  disabled={isImporting}
                  onClick={() => void importBoard(board)}
                  className="flex items-center justify-between rounded-md border border-grey-200 px-3 py-2 text-left text-sm hover:bg-grey-50 disabled:opacity-60 dark:border-grey-700 dark:hover:bg-grey-800"
                >
                  <span className="truncate font-medium">{board.title}</span>
                  <span className="ml-3 shrink-0 text-xs text-grey-500">
                    {board.cardCount} Karten
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <UploadZone
                accept={ACCEPTED_TYPES}
                maxSizeMB={25}
                onFileSelected={handleFileSelected}
                disabled={isImporting}
                icon={<FiTrello size={28} />}
                title={isImporting ? 'Wird importiert…' : 'Export-Datei hochladen'}
                dragActiveTitle="Datei hier ablegen"
                subtitle="Trello, Nextcloud Deck oder Wekan (.json) · Asana, Jira, Planner u. a. (.csv, .xlsx)"
              />
              <p className="mt-3 text-center text-xs text-grey-500">
                Übernommen werden Spalten, Karten, Beschreibungen, Labels, Fälligkeiten, Checklisten
                und Zuständige (als Namen). Kommentare und Anhänge nicht.
              </p>
            </>
          )}

          {error && (
            <p className="mt-3 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
