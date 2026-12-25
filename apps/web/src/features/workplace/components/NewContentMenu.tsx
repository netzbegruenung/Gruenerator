import { DocsProvider } from '@gruenerator/docs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { Suspense, lazy, useRef, useState } from 'react';
import {
  PiBookOpenText,
  PiFilePdf,
  PiFileText,
  PiKanban,
  PiPlus,
  PiPresentation,
  PiScribbleLoop,
  PiSquaresFour,
  PiTable,
  PiUploadSimple,
} from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';

import {
  OFFICE_SUITE_TOOLS,
  type OfficeSuiteTool,
  filterWorkplaceTools,
} from '../../../config/workplaceToolsConfig';
import { webAppDocsAdapter } from '../../docs/docsAdapter';
import { useOfficeCreate } from '../../docs/useOfficeCreate';
import { usePdfUpload } from '../../docs/usePdfUpload';

import type { IconType } from '../../../config/icons';

/** One word per entry (the menu itself already says „neu“) and one line-icon family,
 * so the list reads as one set instead of each tool's own icon. */
const OFFICE_LOOK: Record<string, { title: string; icon: IconType }> = {
  vorlagen: { title: 'Aus Vorlage', icon: PiSquaresFour },
  docs: { title: 'Dokument', icon: PiFileText },
  sheets: { title: 'Tabelle', icon: PiTable },
  presentations: { title: 'Präsentation', icon: PiPresentation },
  boards: { title: 'Board', icon: PiKanban },
};

const LazyImportDialog = lazy(() => import('../../import/ImportDialog'));

interface Entry {
  id: string;
  title: string;
  icon: IconType;
  onSelect: () => void;
}

function NewContentMenuInner() {
  const navigate = useNavigate();
  const { createBlankDocument, createBlankBoard, createBlankSheet, createBlankPresentation } =
    useOfficeCreate();
  const [importOpen, setImportOpen] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);
  const { open: openPdf, uploading: pdfUploading } = usePdfUpload();

  // Blank resources first (the common case), then the entries that open a
  // gallery or dialog instead of creating something right away. The Office
  // entries keep their per-instance filter; the menu only shortens their titles.
  const office = filterWorkplaceTools(OFFICE_SUITE_TOOLS);
  const create = (kind: OfficeSuiteTool['create']) => {
    if (kind === 'gallery') void navigate('/workplace?neu=vorlagen');
    else if (kind === 'board') createBlankBoard();
    else if (kind === 'sheet') void createBlankSheet();
    else if (kind === 'pres') void createBlankPresentation();
    else void createBlankDocument();
  };
  const officeEntries = (ids: readonly string[]): Entry[] =>
    ids.flatMap((id) => {
      const tool = office.find((t) => t.id === id);
      return tool
        ? [
            {
              id,
              title: OFFICE_LOOK[id]?.title ?? tool.title,
              icon: OFFICE_LOOK[id]?.icon ?? tool.icon,
              onSelect: () => create(tool.create),
            },
          ]
        : [];
    });

  const blank: Entry[] = [
    ...officeEntries(['docs', 'sheets', 'presentations', 'boards']),
    {
      id: 'whiteboard',
      title: 'Whiteboard',
      icon: PiScribbleLoop,
      onSelect: () => createBlankBoard('whiteboard'),
    },
    {
      id: 'wissen',
      title: 'Notebook',
      icon: PiBookOpenText,
      onSelect: () => void navigate('/notebooks/neu'),
    },
  ];
  const templates = officeEntries(['vorlagen']);

  return (
    <>
      {/* Outside the menu: its content unmounts on close, the picker must outlive it. */}
      <input
        ref={pdfInput}
        type="file"
        accept="application/pdf"
        aria-label="PDF bearbeiten"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void openPdf(file);
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Neu erstellen"
            title="Neu erstellen"
            className="group touch-target inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-grey-200 bg-background text-foreground-heading transition-colors hover:bg-grey-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 data-[state=open]:bg-grey-100 dark:border-grey-700 dark:hover:bg-grey-800 dark:data-[state=open]:bg-grey-800"
          >
            <PiPlus
              aria-hidden
              className="size-[18px] transition-transform duration-200 group-data-[state=open]:rotate-45 motion-reduce:transition-none"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="min-w-[232px] rounded-2xl p-1.5">
          {blank.map((entry) => (
            <MenuEntry key={entry.id} entry={entry} />
          ))}
          <DropdownMenuSeparator className="mx-2 my-1.5" />
          {templates.map((entry) => (
            <MenuEntry key={entry.id} entry={entry} />
          ))}
          {/* PDF and import inline: the PDF handler reads a ref, which must not run through a render-time map. */}
          <MenuEntry
            entry={{
              id: 'pdf',
              title: pdfUploading ? 'PDF wird geladen …' : 'PDF bearbeiten …',
              icon: PiFilePdf,
              onSelect: () => {
                if (!pdfUploading) pdfInput.current?.click();
              },
            }}
          />
          <MenuEntry
            entry={{
              id: 'import',
              title: 'Datei importieren …',
              icon: PiUploadSimple,
              onSelect: () => setImportOpen(true),
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {importOpen && (
        <Suspense fallback={null}>
          <LazyImportDialog open={importOpen} onOpenChange={setImportOpen} />
        </Suspense>
      )}
    </>
  );
}

function MenuEntry({ entry }: { entry: Entry }) {
  const Icon = entry.icon;
  return (
    <DropdownMenuItem onSelect={entry.onSelect} className="h-9 gap-2.5 rounded-[10px] px-2.5">
      <Icon aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
      <span className="text-foreground-heading">{entry.title}</span>
    </DropdownMenuItem>
  );
}

/** The plus beside „Zuletzt": the empty Office resources, a new Notebook, templates, a PDF to edit and the import. */
export function NewContentMenu() {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <NewContentMenuInner />
    </DocsProvider>
  );
}
