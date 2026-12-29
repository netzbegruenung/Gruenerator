import { useCreateDocument, useDocsAdapter } from '@gruenerator/docs';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  UploadZone,
  cn,
  useAnnouncement,
} from '@gruenerator/ui';
import { useCallback, useState } from 'react';
import { FiFileText, FiType, FiUpload } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { productText } from '../../config/product';
import { useBoardsTyped } from '../../hooks/useBoardsTyped';
import { useAuthStore } from '../../stores/authStore';
import {
  BoardChoiceList,
  BoardTableMapping,
  type TableStep,
} from '../boards/transfer/BoardImportSteps';
import { type ImportedBoard } from '../boards/transfer/buildBoard';
import { parseBoardJson } from '../boards/transfer/importJson';
import { guessMapping, looksLikeTaskList, readTable } from '../boards/transfer/importTable';
import { importDocumentFile } from '../docs/importDocument';
import { uploadPdf } from '../docs/usePdfUpload';
import { WolkeImportPanel } from '../docs/WolkeImportPanel';
import { readWorkbook, titleFromFilename } from '../sheets/readWorkbook';

import { IMPORT_ACCEPT, routeForFile } from './routeForFile';

export type ImportSource = 'device' | 'wolke';

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSource?: ImportSource;
}

type Step =
  | { kind: 'upload' }
  | { kind: 'working'; message: string }
  | { kind: 'pdfChoice'; file: File }
  | { kind: 'boardChoice'; boards: ImportedBoard[] }
  | { kind: 'boardTable'; table: TableStep; file: File };

/**
 * Ein Import für Dokumente, PDFs, Tabellen und Boards. Was entsteht, entscheidet die
 * Datei (`routeForFile`): ein PDF bleibt auf Wunsch ein PDF (PDF-Editor) oder
 * wird ein Text-Dokument, Text- und Office-Dateien werden Dokumente (Server,
 * OCR), JSON aus Trello/Deck/Wekan wird ein Board, und eine Tabelle wird ein
 * Board, wenn ihre Kopfzeile nach einer Aufgabenliste aussieht — sonst eine
 * Tabelle. Im Board-Schritt bleibt „Als Tabelle importieren" als Ausweg.
 */
export default function ImportDialog({
  open,
  onOpenChange,
  initialSource = 'device',
}: ImportDialogProps) {
  const adapter = useDocsAdapter();
  const navigate = useNavigate();
  const createDocument = useCreateDocument();
  const { createBoard } = useBoardsTyped({ enabled: false });
  const userId = String(useAuthStore((s) => s.user?.id) ?? '');

  const [source, setSource] = useState<ImportSource>(initialSource);
  const [step, setStep] = useState<Step>({ kind: 'upload' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(step.kind === 'working' ? step.message : '', 'polite');
  useAnnouncement(error ?? '', 'assertive');

  const close = useCallback(() => {
    onOpenChange(false);
    setStep({ kind: 'upload' });
    setError(null);
  }, [onOpenChange]);

  const fail = useCallback((err: unknown, fallback: string) => {
    setError(err instanceof Error ? err.message : fallback);
    setStep({ kind: 'upload' });
    setBusy(false);
  }, []);

  const importBoard = useCallback(
    async (board: ImportedBoard) => {
      setBusy(true);
      setError(null);
      try {
        const created = await createBoard.mutateAsync({ title: board.title, boardType: 'kanban' });
        close();
        void navigate(`/boards/${created.id}`, { state: { generatedStructure: board.structure } });
      } catch {
        setError('Das Board konnte nicht angelegt werden.');
      } finally {
        setBusy(false);
      }
    },
    [close, createBoard, navigate]
  );

  const importSheet = useCallback(
    async (file: File) => {
      setBusy(true);
      setStep({ kind: 'working', message: 'Die Tabelle wird umgewandelt …' });
      try {
        const workbook = await readWorkbook(file);
        const doc = await createDocument.mutateAsync({
          title: titleFromFilename(file.name),
          documentSubtype: 'sheets',
        });
        close();
        // The parsed workbook rides `location.state` into the Univer editor,
        // which seeds it on first open.
        void navigate(`/office/${doc.id}`, { state: { sheetTemplate: workbook } });
      } catch (err) {
        fail(err, 'Die Tabelle konnte nicht gelesen werden.');
      } finally {
        setBusy(false);
      }
    },
    [close, createDocument, fail, navigate]
  );

  const importAsDocument = useCallback(
    async (file: File, presentation: boolean) => {
      setBusy(true);
      setStep({
        kind: 'working',
        message: presentation
          ? 'Die Präsentation wird als Text-Dokument eingelesen …'
          : 'Die Datei wird eingelesen …',
      });
      try {
        const documentId = await importDocumentFile(adapter, file);
        close();
        adapter.navigateToDocument(documentId);
      } catch (err) {
        fail(err, 'Die Datei konnte nicht gelesen werden.');
      } finally {
        setBusy(false);
      }
    },
    [adapter, close, fail]
  );

  const openInPdfEditor = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      setStep({ kind: 'working', message: 'Das PDF wird geöffnet …' });
      try {
        const documentId = await uploadPdf(file);
        close();
        void navigate(`/office/${documentId}`);
      } catch (err) {
        fail(err, 'Das PDF konnte nicht geöffnet werden.');
      } finally {
        setBusy(false);
      }
    },
    [close, fail, navigate]
  );

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      const route = routeForFile(file.name);
      try {
        if (route.kind === 'unsupported') {
          throw new Error(
            productText(
              'Diese Datei kann der Grünerator nicht importieren. Möglich sind Dokumente (PDF, Word, ODT, PowerPoint, Text), Tabellen (Excel, CSV, ODS) und Board-Exporte (Trello, Nextcloud Deck, Wekan).'
            )
          );
        }
        if (route.kind === 'pdf') {
          setStep({ kind: 'pdfChoice', file });
          return;
        }
        if (route.kind === 'document') {
          await importAsDocument(file, route.presentation);
          return;
        }
        if (route.kind === 'boardJson') {
          const boards = parseBoardJson(await file.text(), userId);
          if (boards.length === 1) await importBoard(boards[0]);
          else setStep({ kind: 'boardChoice', boards });
          return;
        }
        // Tabelle: Board, wenn ihre Kopfzeile nach Aufgaben aussieht, sonst ein Tabellenblatt.
        const table = await readTable(new Uint8Array(await file.arrayBuffer()));
        if (!looksLikeTaskList(table.headers)) {
          await importSheet(file);
          return;
        }
        setStep({
          kind: 'boardTable',
          file,
          table: {
            table,
            title: titleFromFilename(file.name),
            mapping: guessMapping(table.headers),
          },
        });
      } catch (err) {
        fail(err, 'Die Datei konnte nicht gelesen werden.');
      } finally {
        setBusy(false);
      }
    },
    [fail, importAsDocument, importBoard, importSheet, userId]
  );

  const showSourceSwitch = step.kind === 'upload';

  return (
    <Dialog
      open={open}
      onOpenChange={busy ? undefined : (next) => (next ? onOpenChange(true) : close())}
    >
      <DialogContent className="max-w-[34rem]">
        <DialogHeader>
          <DialogTitle>
            {step.kind === 'boardTable' ? 'Als Board importieren' : 'Importieren'}
          </DialogTitle>
        </DialogHeader>

        <div className="mt-2 flex flex-col gap-4">
          {showSourceSwitch && (
            <div
              role="tablist"
              aria-label="Quelle"
              className="inline-flex gap-0.5 self-start rounded-lg bg-input-bg p-[3px]"
            >
              {(
                [
                  ['device', 'Vom Gerät'],
                  ['wolke', productText('Aus Wolke')],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={source === id}
                  tabIndex={source === id ? 0 : -1}
                  onClick={() => setSource(id)}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                    const next = source === 'device' ? 'wolke' : 'device';
                    setSource(next);
                    const tabs = e.currentTarget.parentElement?.querySelectorAll('button');
                    tabs?.[next === 'device' ? 0 : 1]?.focus();
                  }}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600',
                    source === id
                      ? 'bg-background-pure text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {step.kind === 'upload' && source === 'device' && (
            <>
              <UploadZone
                accept={IMPORT_ACCEPT}
                maxSizeMB={50}
                onFileSelected={(file) => void handleFile(file)}
                onError={setError}
                disabled={busy}
                icon={<FiUpload size={28} />}
                title="Datei ablegen oder auswählen"
                dragActiveTitle="Datei hier ablegen"
                subtitle="Dokument, Tabelle oder Board · bis 50 MB"
              />
              <p className="text-center text-xs text-grey-500">
                Dokumente: PDF, Word, ODT, PowerPoint, Text, Markdown · Tabellen: Excel, CSV, ODS ·
                Boards: Trello, Nextcloud Deck, Wekan (JSON) sowie Aufgabenlisten aus Asana, Jira
                oder Planner (CSV, Excel)
              </p>
            </>
          )}

          {step.kind === 'upload' && source === 'wolke' && (
            <WolkeImportPanel
              onBusyChange={setBusy}
              onImported={(documentId) => {
                close();
                adapter.navigateToDocument(documentId);
              }}
            />
          )}

          {step.kind === 'pdfChoice' && (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-sm text-muted-foreground">
                Was soll aus „{step.file.name}“ werden?
              </p>
              <PdfChoiceButton
                icon={FiFileText}
                title="Als PDF bearbeiten"
                description="Das Original bleibt erhalten. Ausfüllen, schwärzen, kommentieren."
                disabled={busy}
                onClick={() => void openInPdfEditor(step.file)}
              />
              <PdfChoiceButton
                icon={FiType}
                title="Als Text-Dokument einlesen"
                description="Der Text wird übernommen und lässt sich frei umschreiben."
                disabled={busy}
                onClick={() => void importAsDocument(step.file, false)}
              />
              <Button
                type="button"
                variant="ghost"
                className="self-start"
                disabled={busy}
                onClick={() => setStep({ kind: 'upload' })}
              >
                Andere Datei
              </Button>
            </div>
          )}

          {step.kind === 'working' && (
            <div className="flex items-center justify-center gap-2 py-8">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-grey-300 border-t-primary-600" />
              <span className="text-sm text-grey-500">{step.message}</span>
            </div>
          )}

          {step.kind === 'boardChoice' && (
            <BoardChoiceList
              boards={step.boards}
              disabled={busy}
              onPick={(board) => void importBoard(board)}
            />
          )}

          {step.kind === 'boardTable' && (
            <BoardTableMapping
              step={step.table}
              userId={userId}
              busy={busy}
              onChange={(table) => setStep({ ...step, table })}
              onCreate={(board) => void importBoard(board)}
              secondaryAction={
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setStep({ kind: 'upload' })}
                  >
                    Andere Datei
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void importSheet(step.file)}
                  >
                    Als Tabelle importieren
                  </Button>
                </>
              }
            />
          )}

          {error && <p className="text-center text-sm text-red-600 dark:text-red-400">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PdfChoiceButton({
  icon: Icon,
  title,
  description,
  disabled,
  onClick,
}: {
  icon: typeof FiFileText;
  title: string;
  description: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex cursor-pointer items-start gap-3 rounded-xl border border-grey-200 bg-transparent p-3 text-left transition-colors hover:bg-grey-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 disabled:cursor-default disabled:opacity-60 dark:border-grey-700 dark:hover:bg-grey-800/40"
    >
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-foreground-heading" />
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-foreground-heading">{title}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}
