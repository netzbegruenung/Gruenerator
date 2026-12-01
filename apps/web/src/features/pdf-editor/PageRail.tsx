import { PdfPageView, displaySize } from './PdfPageView';

import type { PdfPageRef } from '@gruenerator/contracts';
import type { PDFDocumentProxy } from 'pdfjs-dist';

const RAIL_WIDTH = 132;

/** Thumbnails of all pages, 132 px wide; a click scrolls the page into view. */
export function PageRail({
  pages,
  docs,
}: {
  pages: PdfPageRef[];
  docs: Record<string, PDFDocumentProxy>;
}) {
  return (
    <nav
      aria-label="Seiten"
      className="hidden md:flex flex-col gap-sm overflow-y-auto p-sm border-r border-grey-200 dark:border-grey-700 bg-background"
      style={{ width: RAIL_WIDTH + 24 }}
    >
      {pages.map((page, i) => {
        const scale = RAIL_WIDTH / displaySize(page, 1).width;
        return (
          <button
            key={page.id}
            type="button"
            className="flex flex-col items-center gap-1 bg-transparent border-none cursor-pointer p-0"
            aria-label={`Zu Seite ${i + 1}`}
            onClick={() =>
              document
                .getElementById(`pdfe-page-${page.id}`)
                ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
            }
          >
            <span aria-hidden="true" className="pointer-events-none">
              <PdfPageView
                page={page}
                doc={docs[page.source] ?? null}
                scale={scale}
                root={null}
                anchor={false}
                textLayer={false}
                label={`Vorschau Seite ${i + 1}`}
              />
            </span>
            <span className="text-xs text-grey-500">{i + 1}</span>
          </button>
        );
      })}
    </nav>
  );
}
