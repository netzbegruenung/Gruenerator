import { Dialog, DialogContent, DialogHeader, DialogTitle, UploadZone } from '@gruenerator/ui';
import { useCallback, useState } from 'react';
import { FiTrello } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { useBoardsTyped } from '../../../hooks/useBoardsTyped';
import { useAuthStore } from '../../../stores/authStore';

import { DeckImportError, parseNextcloudDeckExport, type ImportedDeckBoard } from './nextcloudDeck';

interface BoardImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Läuft nach dem Anlegen, vor der Navigation — z. B. um die Einstellungen zu schließen. */
  onImported?: () => void;
}

const ACCEPTED_TYPES = { 'application/json': ['.json'] } as const;

/**
 * Importiert einen Nextcloud-Deck-Export als neues Board. Die Datei wird im
 * Browser gelesen und umgewandelt; angelegt wird ein leeres Board, dessen
 * Struktur wie bei Vorlagen und Duplikaten über `location.state` ins Yjs-Dokument
 * kommt (`useBoardState`). Kein eigener Endpoint, die Datei verlässt den Browser nicht.
 */
export default function BoardImportDialog({
  open,
  onOpenChange,
  onImported,
}: BoardImportDialogProps) {
  const navigate = useNavigate();
  const userId = useAuthStore((s) => s.user?.id);
  const { createBoard } = useBoardsTyped({ enabled: false });
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<ImportedDeckBoard[] | null>(null);

  const importBoard = useCallback(
    async (board: ImportedDeckBoard) => {
      setIsImporting(true);
      setError(null);
      try {
        const created = await createBoard.mutateAsync({ title: board.title, boardType: 'kanban' });
        onOpenChange(false);
        onImported?.();
        void navigate(`/boards/${created.id}`, {
          state: { generatedStructure: board.structure },
        });
      } catch {
        setError('Das Board konnte nicht angelegt werden.');
        setIsImporting(false);
      }
    },
    [createBoard, navigate, onOpenChange, onImported]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setError(null);
      try {
        const boards = parseNextcloudDeckExport(
          JSON.parse(await file.text()),
          String(userId ?? '')
        );
        if (boards.length === 1) await importBoard(boards[0]);
        else setChoices(boards);
      } catch (err) {
        setError(
          err instanceof DeckImportError
            ? err.message
            : 'Die Datei ist kein gültiges JSON aus Nextcloud Deck.'
        );
      }
    },
    [importBoard, userId]
  );

  return (
    <Dialog open={open} onOpenChange={isImporting ? undefined : onOpenChange}>
      <DialogContent className="max-w-[32rem]">
        <DialogHeader>
          <DialogTitle>Board importieren</DialogTitle>
        </DialogHeader>

        <div className="mt-2">
          {choices ? (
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
            <UploadZone
              accept={ACCEPTED_TYPES}
              maxSizeMB={25}
              onFileSelected={handleFileSelected}
              disabled={isImporting}
              icon={<FiTrello size={28} />}
              title={isImporting ? 'Wird importiert…' : 'Nextcloud-Deck-Export hochladen'}
              dragActiveTitle="Datei hier ablegen"
              subtitle="In Deck: Board-Menü → „Board exportieren“ (.json)"
            />
          )}

          <p className="mt-3 text-center text-xs text-grey-500">
            Übernommen werden Spalten, Karten, Beschreibungen, Labels, Fälligkeiten und Zuständige
            (als Namen). Kommentare und Anhänge stehen nicht im Export.
          </p>

          {error && (
            <p className="mt-3 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
