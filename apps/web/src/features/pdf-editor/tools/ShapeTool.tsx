import { useState } from 'react';

import { addItem } from '../mutations/items';
import { usePdfItemUiStore } from '../pdfItemUiStore';
import { usePdfUiStore } from '../pdfUiStore';

import { pagePoint, toolSurfaceStyle, type ToolProps } from './toolSupport';

import type { Point } from '../geometry';

export const SHAPE_DEFAULTS = { stroke: '#005437', width: 2, w: 100, h: 60 } as const;

const spanOf = (a: Point, b: Point) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

/** Drag out a box; a plain click drops a default-sized shape. */
export function ShapeTool({ page, ctx, view }: ToolProps) {
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);

  const finish = () => {
    if (!drag) return;
    let box = spanOf(drag.from, drag.to);
    if (box.w < 4 && box.h < 4) {
      box = { x: drag.from.x, y: drag.from.y, w: SHAPE_DEFAULTS.w, h: SHAPE_DEFAULTS.h };
    }
    const id = crypto.randomUUID();
    addItem(ctx.ydoc, {
      type: 'shape',
      id,
      pageId: page.pageId,
      box,
      shape: usePdfItemUiStore.getState().shapeKind,
      stroke: SHAPE_DEFAULTS.stroke,
      fill: null,
      width: SHAPE_DEFAULTS.width,
    });
    usePdfUiStore.getState().setSelection([id]);
    usePdfUiStore.getState().setTool('select');
    setDrag(null);
  };

  const preview = drag ? spanOf(drag.from, drag.to) : null;
  return (
    <div
      data-testid="pdfe-tool-shape"
      style={{ ...toolSurfaceStyle, cursor: 'crosshair' }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const p = pagePoint(e, view);
        setDrag({ from: p, to: p });
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        const to = pagePoint(e, view);
        setDrag({ from: drag.from, to });
      }}
      onPointerUp={finish}
      onPointerCancel={() => setDrag(null)}
    >
      {preview && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: preview.x * page.scale,
            top: preview.y * page.scale,
            width: preview.w * page.scale,
            height: preview.h * page.scale,
            border: `1px dashed ${SHAPE_DEFAULTS.stroke}`,
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}
