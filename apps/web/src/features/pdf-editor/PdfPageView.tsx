import { useEffect, useRef, useState, type ReactNode } from 'react';

import { loadPdfJs } from '../notebook/citation-pdf/pdfDocument';

import type { PdfPageRef } from '@gruenerator/contracts';
import type { PDFDocumentProxy } from 'pdfjs-dist';

import '../notebook/citation-pdf/citationPdf.css';
import './pdfEditor.css';

import { overlayTransform, type PdfPageInfo } from './pageLayers';

/** Device pixels per CSS pixel, capped like the citation viewer. */
const MAX_DPR = 2;

export function displaySize(page: PdfPageRef, scale: number) {
  const turned = page.rotation === 90 || page.rotation === 270;
  return {
    width: (turned ? page.height : page.width) * scale,
    height: (turned ? page.width : page.height) * scale,
  };
}

/**
 * One page: a white sheet (blank page) or the pdf.js canvas plus text layer,
 * then the overlay slot. pdf.js renders only once the page is near the
 * scroll area (600 px rootMargin); before that it is a sized placeholder.
 */
export function PdfPageView({
  page,
  doc,
  scale,
  root,
  textLayer = true,
  renderPageOverlays,
  label,
  anchor = true,
}: {
  page: PdfPageRef;
  /** The pdf.js document of `page.source`; `null` while loading or for blank pages. */
  doc: PDFDocumentProxy | null;
  scale: number;
  root: HTMLElement | null;
  textLayer?: boolean;
  renderPageOverlays?: (page: PdfPageInfo) => ReactNode;
  label: string;
  /** Gives the sheet its `pdfe-page-<id>` DOM id (the rail scrolls to it); thumbnails opt out. */
  anchor?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const blank = page.source === 'blank';
  const [seen, setNear] = useState(false);
  const near = seen || typeof IntersectionObserver === 'undefined';
  const { width, height } = displaySize(page, scale);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || near || blank) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { root, rootMargin: '600px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [root, near, blank]);

  useEffect(() => {
    if (blank || !near || !doc) return;
    let cancelled = false;
    let cancelRender: (() => void) | null = null;
    void (async () => {
      const pdfjs = await loadPdfJs();
      const pdfPage = await doc.getPage(page.index + 1);
      if (cancelled) return;
      // pdf.js 6: `rotation` is absolute (it defaults to the page's own /Rotate),
      // and `PdfPageRef.rotation` already includes that /Rotate.
      const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      const task = pdfPage.render({
        canvas,
        viewport,
        transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0],
      });
      cancelRender = () => task.cancel();
      await task.promise.catch(() => undefined);
      if (cancelled || !textLayer) return;
      const container = textRef.current;
      if (!container) return;
      container.replaceChildren();
      hostRef.current?.style.setProperty('--total-scale-factor', String(viewport.scale));
      const layer = new pdfjs.TextLayer({
        textContentSource: await pdfPage.getTextContent(),
        container,
        viewport,
      });
      await layer.render().catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      cancelRender?.();
    };
  }, [blank, near, doc, page.index, page.rotation, scale, textLayer]);

  return (
    <div
      ref={hostRef}
      id={anchor ? `pdfe-page-${page.id}` : undefined}
      // Ziel für „Zu Seite n" in der Seitenleiste: der Fokus folgt dem Sprung.
      tabIndex={anchor ? -1 : undefined}
      className="cpdf-page pdfe-page"
      role="group"
      aria-label={label}
      style={{ width, height }}
    >
      {!blank && <canvas ref={canvasRef} aria-hidden="true" />}
      {!blank && textLayer && <div ref={textRef} className="textLayer" />}
      {renderPageOverlays && (
        <div className="pdfe-overlay">
          <div
            className="pdfe-overlay-frame"
            data-testid="pdfe-overlay-frame"
            style={{
              width: page.width * scale,
              height: page.height * scale,
              transform: overlayTransform(page.rotation, width, height),
            }}
          >
            {renderPageOverlays({
              pageId: page.id,
              index: page.index,
              width: page.width,
              height: page.height,
              rotation: page.rotation,
              scale,
            })}
          </div>
        </div>
      )}
    </div>
  );
}
