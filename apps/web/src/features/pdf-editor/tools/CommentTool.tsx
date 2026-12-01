import { pageCenterBox } from '../geometry';
import { usePdfCommentsStore } from '../pdfCommentsStore';

import { pagePoint, toolSurfaceStyle, type ToolProps } from './toolSupport';

/** A click or Enter (page centre) puts a pin down; the text is written in the comments panel. */
export function CommentTool({ page, view, pageNumber }: ToolProps & { pageNumber: number }) {
  return (
    <button
      type="button"
      data-testid="pdfe-tool-comment"
      aria-label={`Kommentar auf Seite ${pageNumber}: Eingabetaste setzt einen Kommentar in die Seitenmitte`}
      style={{
        ...toolSurfaceStyle,
        cursor: 'crosshair',
        background: 'transparent',
        border: 0,
        padding: 0,
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const c = pageCenterBox(page, 0, 0);
        usePdfCommentsStore.getState().startPin({ pageId: page.pageId, x: c.x, y: c.y });
      }}
      onClick={(e) => {
        if (e.detail === 0) return; // keyboard "click" is handled by onKeyDown
        const p = pagePoint(e, view);
        usePdfCommentsStore.getState().startPin({ pageId: page.pageId, x: p.x, y: p.y });
      }}
    />
  );
}
