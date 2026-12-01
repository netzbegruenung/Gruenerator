import { DocsProvider } from '@gruenerator/docs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from '@gruenerator/ui';
import { Suspense, lazy, useMemo, useRef, useState } from 'react';
import { FiChevronDown, FiFileText, FiUpload } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { getIcon } from '../../../config/icons';
import { getToolTheme } from '../../../config/toolTheme';
import { OFFICE_SUITE_TOOLS, filterWorkplaceTools } from '../../../config/workplaceToolsConfig';
import { webAppDocsAdapter } from '../../docs/docsAdapter';
import { usePdfUpload } from '../../docs/OpenPdfButton';
import { useOfficeCreate } from '../../docs/useOfficeCreate';

import { SECTION_LINK } from './arbeitenGrid';

import type { IconType } from '../../../config/icons';

const LazyImportDialog = lazy(() => import('../../import/ImportDialog'));

interface Entry {
  id: string;
  title: string;
  description: string;
  icon: IconType;
  /** Tool theme for the icon tile; defaults to `id`. */
  themeKey?: string;
  onSelect: () => void;
}

function NewContentMenuInner() {
  const navigate = useNavigate();
  const { createBlankDocument, createBlankBoard, createBlankSheet, createBlankPresentation } =
    useOfficeCreate();
  const [importOpen, setImportOpen] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);
  const { open: openPdf, uploading: pdfUploading } = usePdfUpload();

  const entries = useMemo<Entry[]>(() => {
    const office = filterWorkplaceTools(OFFICE_SUITE_TOOLS).map((tool) => ({
      id: tool.id,
      title: tool.title,
      description: tool.description,
      icon: tool.icon,
      onSelect: () => {
        if (tool.create === 'gallery') void navigate('/office');
        else if (tool.create === 'board') createBlankBoard();
        else if (tool.create === 'sheet') void createBlankSheet();
        else if (tool.create === 'pres') void createBlankPresentation();
        else void createBlankDocument();
      },
    }));
    return [
      ...office,
      {
        id: 'whiteboard',
        title: 'Neues Whiteboard',
        description: 'Freie Fläche für Ideen & Skizzen',
        icon: getIcon('navigation', 'boards')!,
        onSelect: () => createBlankBoard('whiteboard'),
      },
      {
        id: 'wissen',
        title: 'Notebook',
        description: 'Eigene Quellen sammeln & befragen',
        icon: getIcon('navigation', 'notebooks')!,
        onSelect: () => void navigate('/notebooks/neu'),
      },
    ];
  }, [navigate, createBlankDocument, createBlankBoard, createBlankSheet, createBlankPresentation]);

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
            className={cn(
              SECTION_LINK,
              'inline-flex cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600'
            )}
          >
            Neu erstellen
            <FiChevronDown aria-hidden className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="min-w-[260px] rounded-xl p-1.5">
          {entries.map((entry) => (
            <MenuEntry key={entry.id} entry={entry} />
          ))}
          <MenuEntry
            entry={{
              id: 'pdf',
              title: pdfUploading ? 'PDF wird geladen …' : 'PDF bearbeiten',
              description: 'Ausfüllen, schwärzen, kommentieren',
              icon: FiFileText,
              themeKey: 'office',
              onSelect: () => {
                if (!pdfUploading) pdfInput.current?.click();
              },
            }}
          />
          <DropdownMenuSeparator />
          <MenuEntry
            entry={{
              id: 'import',
              title: 'Importieren …',
              description: 'Dokument, PDF, Tabelle oder Board aus einer Datei',
              icon: FiUpload,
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
  const theme = getToolTheme(entry.themeKey ?? entry.id);
  const Icon = entry.icon;
  return (
    <DropdownMenuItem onSelect={entry.onSelect} className="gap-3 rounded-lg px-2.5 py-2">
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${theme?.tile ?? 'bg-grey-50 dark:bg-grey-800/40'}`}
      >
        <Icon className={`size-5 ${theme?.icon ?? ''}`} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-foreground-heading">{entry.title}</span>
        <span className="text-xs text-muted-foreground">{entry.description}</span>
      </span>
    </DropdownMenuItem>
  );
}

/** „Neu erstellen" beside „Zuletzt": the empty Office resources, a PDF to edit, a new Notebook and the import. */
export function NewContentMenu() {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <NewContentMenuInner />
    </DocsProvider>
  );
}
