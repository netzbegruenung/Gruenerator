import {
  DOCUMENT_UPLOAD_FORMAT_HINT,
  NOTEBOOK_MAX_DOCUMENTS,
  type NotebookDocumentRecord,
  type NotebookSourcePriority,
} from '@gruenerator/contracts';
import { toast, useAnnouncement, useConfirm } from '@gruenerator/ui';
import { useRef, useState, type DragEvent } from 'react';
import { HiUpload } from 'react-icons/hi';

import { DuplicateUploadError, useDocumentsStore } from '../../../../stores/documentsStore';
import { cn } from '../../../../utils/cn';

import { EmptySources, filterByTitle, NoMatches } from './PanelChrome';
import { SourceTable } from './SourceTable';
import {
  ACCEPTED_EXTENSIONS,
  describeRejectedFiles,
  dropSameContent,
  findNameClashes,
  hasFileDrag,
  partitionUploadableFiles,
} from './uploadFiles';

import type { NotebookHubApi } from './useNotebookHub';

/**
 * Hochladen samt verstecktem Dateifeld. Liegt beim Hub, weil der Knopf dafür
 * im Kopf steht und das Panel nur Ablagefläche und Tabelle trägt.
 */
export function useHubUpload(
  hub: NotebookHubApi,
  total: number,
  existing: NotebookDocumentRecord[]
) {
  const uploadFileOnly = useDocumentsStore((s) => s.uploadFileOnly);
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);

  const busy = useRef(false);

  const upload = async (files: File[]) => {
    // A second batch while the first is still unattached would pass the
    // server's duplicate check, which only sees attached sources.
    if (busy.current) {
      toast.info('Bitte warten, bis die laufenden Dateien hochgeladen sind.');
      return;
    }
    busy.current = true;
    try {
      await uploadBatch(files);
    } finally {
      busy.current = false;
    }
  };

  /**
   * Hochladen, dann in EINEM Aufruf anhängen. Scheitert eine Datei mitten in
   * der Reihe, werden die schon hochgeladenen trotzdem angehängt — sonst
   * lägen sie als Dokumente ohne Notebook herum.
   */
  const uploadBatch = async (files: File[]) => {
    const { accepted: picked, rejected } = partitionUploadableFiles(files);
    const accepted = await dropSameContent(picked);
    const clashes = findNameClashes(accepted, existing);
    const choice = clashes.size > 0 ? await askAboutClashes([...clashes.keys()]) : 'keep';
    if (choice === 'cancel') return;
    const replacing = choice === 'replace' ? clashes : new Map<File, NotebookDocumentRecord[]>();
    // Ersetzen zählt wie Hinzufügen: die neue Fassung wird angehängt, solange die
    // alte noch dranhängt, und genau dort prüft der Server das Limit.
    const room = Math.max(0, NOTEBOOK_MAX_DOCUMENTS - total);
    const batch = accepted.slice(0, room);
    if (rejected.length > 0) toast.error(describeRejectedFiles(rejected));
    if (accepted.length > batch.length) {
      toast.error(
        `${accepted.length - batch.length} Datei(en) übersprungen — ein Notebook fasst ${NOTEBOOK_MAX_DOCUMENTS} Quellen.`
      );
    }
    if (batch.length === 0) return;

    setUploading(batch.length);
    const ids: string[] = [];
    const duplicates: string[] = [];
    // Erst abhängen, was wirklich eine neue Fassung bekommen hat: ein inhaltsgleicher
    // Upload endet im 409, und dann bleibt die alte Quelle stehen.
    const superseded: string[] = [];
    try {
      for (const file of batch) {
        try {
          const doc = await uploadFileOnly(file, file.name, hub.collection?.id);
          ids.push(doc.id);
          for (const old of replacing.get(file) ?? []) superseded.push(old.id);
        } catch (err) {
          if (!(err instanceof DuplicateUploadError)) throw err;
          duplicates.push(err.message);
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fehler beim Hochladen der Datei.');
    }
    if (duplicates.length === 1) toast.info(`${duplicates[0]} Nicht noch einmal hochgeladen.`);
    if (duplicates.length > 1) {
      toast.info(
        `${duplicates.length} Dateien liegen schon in diesem Notebook und wurden nicht noch einmal hochgeladen.`
      );
    }
    try {
      await hub.addDocuments(ids);
      if (superseded.length > 0) await hub.removeDocuments(superseded);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Anhängen fehlgeschlagen.');
    } finally {
      setUploading(0);
    }
  };

  /** „Ersetzen" bestätigt, „Beide behalten" ist die dritte Taste, Abbrechen lädt nichts hoch. */
  const askAboutClashes = async (files: File[]): Promise<'replace' | 'keep' | 'cancel'> => {
    let keepBoth = false;
    const single = files.length === 1;
    const replace = await confirm({
      title: single
        ? `„${files[0]!.name}" ist schon im Notebook`
        : `${files.length} Dateien sind schon im Notebook`,
      description: `${single ? '' : `${files.map((f) => f.name).join(', ')}. `}Beim Ersetzen kommt die bisherige Fassung aus dem Notebook heraus, gelöscht wird sie nicht. Behältst du beide, zitieren Antworten auch beide Fassungen.`,
      confirmLabel: 'Ersetzen',
      variant: 'default',
      alternateAction: { label: 'Beide behalten', onSelect: () => (keepBoth = true) },
    });
    if (replace) return 'replace';
    return keepBoth ? 'keep' : 'cancel';
  };

  const input = (
    <input
      ref={inputRef}
      type="file"
      multiple
      hidden
      accept={ACCEPTED_EXTENSIONS.join(',')}
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (files.length > 0) void upload(files);
      }}
    />
  );

  return { upload, pick: () => inputRef.current?.click(), uploading, input };
}

export type HubUpload = ReturnType<typeof useHubUpload>;

interface UploadPanelProps {
  upload: HubUpload;
  rows: NotebookDocumentRecord[];
  query: string;
  onPreview: (doc: NotebookDocumentRecord) => void;
  onRemove: (ids: string[]) => Promise<void>;
  onReindex: (ids: string[]) => Promise<void>;
  onSetPriority?: (doc: NotebookDocumentRecord, priority: NotebookSourcePriority) => void;
}

export function UploadPanel({
  upload: { upload, pick, uploading },
  rows,
  query,
  onPreview,
  onRemove,
  onReindex,
  onSetPriority,
}: UploadPanelProps) {
  const [dragOver, setDragOver] = useState(false);
  useAnnouncement(
    uploading === 0
      ? ''
      : uploading === 1
        ? 'Eine Datei wird hochgeladen…'
        : `${uploading} Dateien werden hochgeladen…`,
    'polite'
  );

  const dropHandlers = {
    onDragEnter: (e: DragEvent<HTMLElement>) => {
      if (!hasFileDrag(e)) return;
      e.preventDefault();
      setDragOver(true);
    },
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (hasFileDrag(e)) e.preventDefault();
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDragOver(false);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!hasFileDrag(e)) return;
      e.preventDefault();
      setDragOver(false);
      void upload(Array.from(e.dataTransfer.files ?? []));
    },
  };

  const visible = filterByTitle(rows, query);

  return (
    <section
      aria-label="Hochgeladene Dateien"
      {...dropHandlers}
      className={cn(
        'flex flex-col gap-sm rounded-xl transition-shadow',
        dragOver && 'ring-2 ring-secondary-600 ring-offset-4 ring-offset-background'
      )}
    >
      {uploading > 0 ? (
        <p className="m-0 text-sm text-grey-500">
          {uploading === 1
            ? 'Eine Datei wird hochgeladen…'
            : `${uploading} Dateien werden hochgeladen…`}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptySources
          icon={<HiUpload aria-hidden className="size-5" />}
          title="Noch keine Dateien"
          text={`${DOCUMENT_UPLOAD_FORMAT_HINT} hochladen oder hierher ziehen – bis ${NOTEBOOK_MAX_DOCUMENTS} Quellen pro Notebook.`}
          cta="Dateien auswählen"
          onCta={pick}
        />
      ) : visible.length === 0 ? (
        <NoMatches query={query} />
      ) : (
        <SourceTable
          rows={visible}
          onPreview={onPreview}
          actions={[
            {
              label: 'Neu indexieren',
              when: (doc) => Boolean(doc.reindexable),
              onSelect: (doc) => void onReindex([doc.id]),
            },
          ]}
          onRemove={onRemove}
          onReindex={onReindex}
          onSetPriority={onSetPriority}
          footer={
            <button
              type="button"
              onClick={pick}
              className="w-full rounded-b-lg border-0 border-t border-dashed border-grey-300 px-md py-md text-center text-[13px] text-grey-500 dark:border-grey-700"
            >
              Dateien hierher ziehen oder{' '}
              <span className="text-secondary-700 dark:text-secondary-300">auswählen</span>
            </button>
          }
        />
      )}
    </section>
  );
}
