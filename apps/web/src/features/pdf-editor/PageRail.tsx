import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { pdfPageRefSchema } from '@gruenerator/contracts';
import { Button, announce } from '@gruenerator/ui';
import { useEffect, useRef } from 'react';
import {
  FiChevronDown,
  FiChevronUp,
  FiFilePlus,
  FiPaperclip,
  FiRotateCw,
  FiTrash2,
  FiX,
} from 'react-icons/fi';
import { z } from 'zod';

import { platformFetch } from '../../utils/platformFetch';

import { appendPages, deletePage, insertBlankAfter, movePage, rotatePage } from './pdfMutations';
import { PdfPageView, displaySize } from './PdfPageView';

import type { PdfPageRef } from '@gruenerator/contracts';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type * as Y from 'yjs';

const RAIL_WIDTH = 132;
const APPEND_FAILED = 'Das PDF konnte nicht angehängt werden.';
const LAST_PAGE_TITLE = 'Ein PDF braucht mindestens eine Seite.';

const appendResponseSchema = z.object({ pages: z.array(pdfPageRefSchema) });

async function toastError(message: string) {
  const { toast } = await import('sonner');
  toast.error(message);
}

async function uploadSource(documentId: string, ydoc: Y.Doc, file: File) {
  try {
    const body = new FormData();
    body.append('file', file);
    const res = await platformFetch(`/api/pdf-documents/${documentId}/sources`, {
      method: 'POST',
      body,
      credentials: 'include',
    });
    if (!res.ok) {
      const known = res.status === 409 || res.status === 413 || res.status === 422;
      const data: unknown = await res.json().catch(() => null);
      const error =
        known && data && typeof data === 'object' && 'error' in data ? data.error : null;
      await toastError(typeof error === 'string' && error ? error : APPEND_FAILED);
      return;
    }
    const parsed = appendResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      await toastError(APPEND_FAILED);
      return;
    }
    appendPages(ydoc, parsed.data.pages);
  } catch {
    await toastError(APPEND_FAILED);
  }
}

interface RailItemProps {
  page: PdfPageRef;
  index: number;
  count: number;
  doc: PDFDocumentProxy | null;
  ydoc: Y.Doc;
  readOnly: boolean;
  onDeleted: (index: number) => void;
}

function RailItem({ page, index, count, doc, ydoc, readOnly, onDeleted }: RailItemProps) {
  const { setNodeRef, transform, transition, listeners, isDragging } = useSortable({
    id: page.id,
    disabled: readOnly,
  });
  const scale = RAIL_WIDTH / displaySize(page, 1).width;
  const n = index + 1;

  // Jede Änderung wird angesagt: die Leiste zeigt sie nur als Bild.
  const move = (to: number) => {
    if (to < 0 || to >= count) return;
    movePage(ydoc, page.id, to);
    announce(`Seite ${n} verschoben, jetzt Seite ${to + 1} von ${count}.`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!e.altKey || readOnly) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(index + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(index - 1);
    }
  };

  const goTo = () => {
    const target = document.getElementById(`pdfe-page-${page.id}`);
    target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    target?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={setNodeRef}
      role="group"
      aria-label={`Seite ${n}`}
      className="flex flex-col items-center gap-1"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        touchAction: 'none',
      }}
      {...(readOnly ? {} : listeners)}
    >
      <button
        type="button"
        className="flex flex-col items-center gap-1 bg-transparent border-none cursor-pointer p-0"
        aria-label={`Zu Seite ${n}`}
        aria-keyshortcuts={readOnly ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}
        onKeyDown={onKeyDown}
        onClick={goTo}
      >
        <span aria-hidden="true" className="pointer-events-none">
          <PdfPageView
            page={page}
            doc={doc}
            scale={scale}
            root={null}
            anchor={false}
            textLayer={false}
            label={`Vorschau Seite ${n}`}
          />
        </span>
        <span className="text-xs text-grey-500">{n}</span>
      </button>
      <div className="flex items-center gap-1">
        {/* Umsortieren ohne Ziehen (WCAG 2.5.7): dieselbe Mutation wie Drag und Alt+Pfeil. */}
        <button
          type="button"
          className="glass-btn"
          aria-label="Nach oben"
          title="Nach oben"
          disabled={readOnly || index === 0}
          onClick={() => move(index - 1)}
        >
          <FiChevronUp aria-hidden="true" />
        </button>
        <button
          type="button"
          className="glass-btn"
          aria-label="Nach unten"
          title="Nach unten"
          disabled={readOnly || index === count - 1}
          onClick={() => move(index + 1)}
        >
          <FiChevronDown aria-hidden="true" />
        </button>
        <button
          type="button"
          className="glass-btn"
          aria-label="Drehen"
          title="Drehen"
          disabled={readOnly}
          onClick={() => {
            rotatePage(ydoc, page.id);
            announce(`Seite ${n} gedreht.`);
          }}
        >
          <FiRotateCw aria-hidden="true" />
        </button>
        <button
          type="button"
          className="glass-btn"
          aria-label="Seite danach einfügen"
          title="Seite danach einfügen"
          disabled={readOnly}
          onClick={() => {
            insertBlankAfter(ydoc, page.id);
            announce(`Leere Seite nach Seite ${n} eingefügt, ${count + 1} Seiten.`);
          }}
        >
          <FiFilePlus aria-hidden="true" />
        </button>
        <button
          type="button"
          className="glass-btn"
          aria-label="Seite löschen"
          title={count <= 1 ? LAST_PAGE_TITLE : 'Seite löschen'}
          disabled={readOnly || count <= 1}
          onClick={() => {
            onDeleted(index);
            deletePage(ydoc, page.id);
            announce(`Seite ${n} gelöscht. Noch ${count - 1} Seiten.`);
          }}
        >
          <FiTrash2 aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Thumbnails of all pages, 132 px wide; a click scrolls the page into view. */
export function PageRail({
  pages,
  docs,
  documentId,
  ydoc,
  readOnly,
  open = false,
  onClose,
  inert = false,
}: {
  open?: boolean;
  /** Closes the full-screen rail below md; without it a phone has no way to reorder pages. */
  onClose?: () => void;
  /** Set while another full-screen panel covers the rail on a phone. */
  inert?: boolean;
  pages: PdfPageRef[];
  docs: Record<string, PDFDocumentProxy>;
  documentId: string;
  ydoc: Y.Doc;
  readOnly: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);
  // Nach dem Löschen ist der fokussierte Knopf weg; der Fokus geht zur Seite,
  // die jetzt an derselben Stelle steht (oder zur neuen letzten).
  const focusAfterDelete = useRef<number | null>(null);
  useEffect(() => {
    const index = focusAfterDelete.current;
    if (index === null) return;
    focusAfterDelete.current = null;
    const targets = navRef.current?.querySelectorAll<HTMLElement>('[aria-label^="Zu Seite "]');
    if (targets?.length) targets[Math.min(index, targets.length - 1)]?.focus();
  }, [pages.length]);
  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const to = pages.findIndex((p) => p.id === over.id);
    if (to >= 0) movePage(ydoc, String(active.id), to);
  };

  return (
    <nav
      ref={navRef}
      id="pdfe-rail"
      inert={inert}
      aria-label="Seiten"
      // Below md the rail is a full-screen overlay opened by "Seiten" (like the sidebar):
      // reordering by the move buttons must stay reachable on a phone (WCAG 2.5.7).
      className={`md:flex md:w-[156px] flex-col gap-sm overflow-y-auto p-sm border-r border-grey-200 dark:border-grey-700 bg-background ${
        open ? 'flex max-md:fixed max-md:inset-0 max-md:z-[200] max-md:w-full' : 'hidden'
      }`}
    >
      {onClose && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="self-end shrink-0 md:hidden"
          aria-label="Seiten schließen"
          onClick={onClose}
        >
          <FiX aria-hidden="true" />
        </Button>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={pages.map((p) => p.id)} strategy={verticalListSortingStrategy}>
          {pages.map((page, i) => (
            <RailItem
              key={page.id}
              page={page}
              index={i}
              count={pages.length}
              doc={docs[page.source] ?? null}
              ydoc={ydoc}
              readOnly={readOnly}
              onDeleted={(index) => {
                focusAfterDelete.current = index;
              }}
            />
          ))}
        </SortableContext>
      </DndContext>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf"
        hidden
        data-testid="pdf-append-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void uploadSource(documentId, ydoc, file);
        }}
      />
      <Button
        variant="outline"
        size="sm"
        disabled={readOnly}
        onClick={() => fileInput.current?.click()}
      >
        <FiPaperclip aria-hidden="true" /> PDF anhängen
      </Button>
    </nav>
  );
}
