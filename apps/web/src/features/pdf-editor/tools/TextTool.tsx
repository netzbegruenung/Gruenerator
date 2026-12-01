import { addItem } from '../mutations/items';
import { usePdfItemUiStore } from '../pdfItemUiStore';
import { usePdfUiStore } from '../pdfUiStore';

import { clamp, pagePoint, toolSurfaceStyle, type ToolProps } from './toolSupport';

export const TEXT_DEFAULTS = { w: 160, fontSize: 14 } as const;

/** A click puts an empty text box on the page and starts typing into it. */
export function TextTool({ page, ctx, view }: ToolProps) {
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- pointer-only placement surface; keyboard users reach the same items via Tab and the panel
    <div
      data-testid="pdfe-tool-text"
      style={{ ...toolSurfaceStyle, cursor: 'text' }}
      onClick={(e) => {
        const p = pagePoint(e, view);
        const h = Math.round(TEXT_DEFAULTS.fontSize * 1.6);
        const id = crypto.randomUUID();
        addItem(ctx.ydoc, {
          type: 'text',
          id,
          pageId: page.pageId,
          box: {
            x: clamp(p.x, 0, Math.max(0, page.width - TEXT_DEFAULTS.w)),
            y: clamp(p.y, 0, Math.max(0, page.height - h)),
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
      }}
    />
  );
}
