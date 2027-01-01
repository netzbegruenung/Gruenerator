import { pageCenterBox } from '../geometry';
import { addItem } from '../mutations/items';
import { usePdfItemUiStore } from '../pdfItemUiStore';
import { usePdfUiStore } from '../pdfUiStore';

import { clamp, pagePoint, toolSurfaceStyle, type ToolProps } from './toolSupport';

export const TEXT_DEFAULTS = { w: 160, fontSize: 14 } as const;

/** A click or Enter (page centre) puts an empty text box on the page and starts typing into it. */
export function TextTool({ page, ctx, view, pageNumber }: ToolProps & { pageNumber: number }) {
  const place = (at: { x: number; y: number }) => {
    const h = Math.round(TEXT_DEFAULTS.fontSize * 1.6);
    const id = crypto.randomUUID();
    addItem(ctx.ydoc, {
      type: 'text',
      id,
      pageId: page.pageId,
      box: {
        x: clamp(at.x, 0, Math.max(0, page.width - TEXT_DEFAULTS.w)),
        y: clamp(at.y, 0, Math.max(0, page.height - h)),
        w: TEXT_DEFAULTS.w,
        h,
      },
      text: '',
      fontSize: TEXT_DEFAULTS.fontSize,
      bold: false,
      italic: false,
      underline: false,
      color: '#000000',
    });
    usePdfUiStore.getState().setSelection([id]);
    usePdfItemUiStore.getState().setEditingId(id);
    usePdfUiStore.getState().setTool('select');
  };

  return (
    <button
      type="button"
      data-testid="pdfe-tool-text"
      aria-label={`Text auf Seite ${pageNumber}: Eingabetaste setzt ein Textfeld in die Seitenmitte`}
      style={{
        ...toolSurfaceStyle,
        cursor: 'text',
        background: 'transparent',
        border: 0,
        padding: 0,
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const c = pageCenterBox(page, TEXT_DEFAULTS.w, 0);
        place({ x: c.x, y: page.height / 2 });
      }}
      onClick={(e) => {
        if (e.detail === 0) return; // keyboard "click" is handled by onKeyDown
        place(pagePoint(e, view));
      }}
    />
  );
}
