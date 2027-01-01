import { useState } from 'react';

import { addRedaction, centerRedactBox, REDACT_DEFAULTS } from './redactTool';
import { pagePoint, toolSurfaceStyle, type ToolProps } from './toolSupport';

import type { Point } from '../geometry';

const MIN_DRAG = 4;

const spanOf = (a: Point, b: Point) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

/** Drag out a black box; a click or Enter drops a default 120 x 24 pt box. The tool stays active. */
export function RedactTool({ page, ctx, view }: ToolProps) {
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);
  const pageNumber = ctx.edits.pages.findIndex((p) => p.id === page.pageId) + 1;

  const finish = () => {
    if (!drag) return;
    let box = spanOf(drag.from, drag.to);
    // A drag thin in either direction would store a zero-size rect, which the export rejects.
    if (box.w < MIN_DRAG || box.h < MIN_DRAG) {
      box = { x: drag.from.x, y: drag.from.y, w: REDACT_DEFAULTS.w, h: REDACT_DEFAULTS.h };
    }
    addRedaction(ctx.ydoc, page.pageId, box);
    setDrag(null);
  };

  const preview = drag ? spanOf(drag.from, drag.to) : null;
  return (
    <>
      <button
        type="button"
        data-testid="pdfe-tool-redact"
        aria-label={`Schwärzen auf Seite ${pageNumber}: Eingabetaste setzt ein Rechteck in die Seitenmitte`}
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
          addRedaction(ctx.ydoc, page.pageId, centerRedactBox(page));
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          const p = pagePoint(e, view);
          setDrag({ from: p, to: p });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          setDrag({ from: drag.from, to: pagePoint(e, view) });
        }}
        onPointerUp={finish}
        onPointerCancel={() => setDrag(null)}
      />
      {preview && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: preview.x * page.scale,
            top: preview.y * page.scale,
            width: preview.w * page.scale,
            height: preview.h * page.scale,
            background: '#000',
            pointerEvents: 'none',
          }}
        />
      )}
    </>
  );
}
