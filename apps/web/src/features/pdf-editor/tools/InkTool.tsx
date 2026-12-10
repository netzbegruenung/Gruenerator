import { useState } from 'react';

import { addItem } from '../mutations/items';
import { usePdfUiStore } from '../pdfUiStore';

import { pagePoint, toolSurfaceStyle, type ToolProps } from './toolSupport';

export const INK_DEFAULTS = { color: '#005437', width: 2 } as const;

/** Freehand line: points are collected locally and written as ONE item on release. */
export function InkTool({ page, ctx, view }: ToolProps) {
  const [points, setPoints] = useState<number[] | null>(null);

  const finish = () => {
    if (points && points.length >= 4) {
      const id = crypto.randomUUID();
      addItem(ctx.ydoc, {
        type: 'ink',
        id,
        pageId: page.pageId,
        paths: [points],
        color: INK_DEFAULTS.color,
        width: INK_DEFAULTS.width,
      });
      usePdfUiStore.getState().setSelection([id]);
    }
    setPoints(null);
  };

  return (
    <div
      data-testid="pdfe-tool-ink"
      style={{ ...toolSurfaceStyle, cursor: 'crosshair' }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const p = pagePoint(e, view);
        setPoints([p.x, p.y, p.x, p.y]);
      }}
      onPointerMove={(e) => {
        if (!points) return;
        const p = pagePoint(e, view);
        setPoints((prev) => (prev ? [...prev, p.x, p.y] : prev));
      }}
      onPointerUp={finish}
      onPointerCancel={() => setPoints(null)}
    >
      {points && (
        <svg
          aria-hidden="true"
          width={page.width * page.scale}
          height={page.height * page.scale}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        >
          <polyline
            fill="none"
            stroke={INK_DEFAULTS.color}
            strokeWidth={INK_DEFAULTS.width * page.scale}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points.map((v) => v * page.scale).join(' ')}
          />
        </svg>
      )}
    </div>
  );
}
