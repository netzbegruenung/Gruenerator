'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { SharepicRegion } from '@gruenerator/contracts';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react';

/**
 * Body of the sharepic/carousel panel: a neutral stage with the image shown
 * frameless, an optional version chip floating top-left and a footer slot for
 * the slide filmstrip.
 */
export function PanelStage({
  children,
  versionChip,
  footer,
}: {
  children: ReactNode;
  versionChip?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background-alt">
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-3 overflow-y-auto p-4">
        {versionChip ? <div className="absolute left-4 top-4 z-10">{versionChip}</div> : null}
        {children}
      </div>
      {footer ? <div className="shrink-0 px-4 pb-4">{footer}</div> : null}
    </div>
  );
}

/** Image class for the stage: no frame, soft shadow. */
export const STAGE_IMAGE_CLASS =
  'max-h-full max-w-full rounded-xl object-contain shadow-lg transition-opacity';

export function VersionChip({
  viewVersion,
  headVersion,
  onStep,
  onRestore,
}: {
  viewVersion: number | null;
  headVersion: number;
  onStep: (delta: -1 | 1) => void;
  onRestore: (() => void) | null;
}) {
  const current = viewVersion ?? headVersion;
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-1 text-xs text-foreground shadow-md">
      <button
        type="button"
        onClick={() => onStep(-1)}
        disabled={current <= 1}
        aria-label="Vorherige Version"
        className="rounded-full p-0.5 hover:bg-primary/10 disabled:opacity-30"
      >
        <ChevronLeft className="size-3.5" aria-hidden="true" />
      </button>
      <span className="tabular-nums">
        Version {current} von {headVersion}
      </span>
      <button
        type="button"
        onClick={() => onStep(1)}
        disabled={current >= headVersion}
        aria-label="Nächste Version"
        className="rounded-full p-0.5 hover:bg-primary/10 disabled:opacity-30"
      >
        <ChevronRight className="size-3.5" aria-hidden="true" />
      </button>
      {onRestore ? (
        <button
          type="button"
          onClick={onRestore}
          className="ml-1 rounded-full px-2 py-0.5 font-medium text-primary hover:bg-primary/10"
        >
          Wiederherstellen
        </button>
      ) : null}
    </div>
  );
}

const MIN_REGION = 0.02;
const STEP = 0.02;
const START_BOX = { x: 0.3, y: 0.375, w: 0.4, h: 0.25 };
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

type Box = Omit<SharepicRegion, 'page'>;

/**
 * The stage image with „Bereich markieren“. While `drawing`, a drag on the image
 * or the keyboard (Arrows move, Shift+Arrows resize, Enter takes, Escape
 * cancels) produces a region normalised to the slide (origin top left). A saved
 * region is drawn as a rectangle on its own slide only. Escape is
 * `preventDefault`ed — the panel header leaves fullscreen on a free Escape —
 * but only when it happens inside this overlay, never in the composer.
 */
export function MarkableImage({
  drawing,
  page,
  region,
  onRegion,
  onCancel,
  children,
}: {
  drawing: boolean;
  page: number;
  region: SharepicRegion | null;
  onRegion: (region: SharepicRegion) => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);

  // Entering draw mode: a centred box to adjust, focus on the overlay.
  useEffect(() => {
    if (!drawing) {
      setBox(null);
      return;
    }
    setBox(START_BOX);
    surface.current?.focus();
  }, [drawing]);

  const cancel = useCallback(() => {
    start.current = null;
    setBox(null);
    onCancel();
  }, [onCancel]);

  useEffect(() => {
    if (!drawing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) return;
      event.preventDefault();
      // Capture phase + stop: the header's listener on the same node would
      // otherwise see this Escape too and leave fullscreen.
      event.stopPropagation();
      cancel();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [drawing, cancel]);

  const point = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };
  };
  const between = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  });

  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (box) onRegion({ page, ...box });
      return;
    }
    const dir = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[event.key];
    if (!dir || !box) return;
    event.preventDefault();
    const [dx, dy] = dir as [number, number];
    if (event.shiftKey) {
      setBox({
        ...box,
        w: Math.min(1 - box.x, Math.max(MIN_REGION, box.w + dx * STEP)),
        h: Math.min(1 - box.y, Math.max(MIN_REGION, box.h + dy * STEP)),
      });
    } else {
      setBox({
        ...box,
        x: Math.min(1 - box.w, Math.max(0, box.x + dx * STEP)),
        y: Math.min(1 - box.h, Math.max(0, box.y + dy * STEP)),
      });
    }
  };

  const shown = drawing ? box : region && region.page === page ? region : null;

  return (
    <div ref={root} className="relative inline-flex max-h-full max-w-full">
      {children}
      {shown ? (
        <div
          aria-label="Markierung"
          role="img"
          className="pointer-events-none absolute rounded-sm border-2 border-primary bg-primary/15"
          style={{
            left: `${shown.x * 100}%`,
            top: `${shown.y * 100}%`,
            width: `${shown.w * 100}%`,
            height: `${shown.h * 100}%`,
          }}
        />
      ) : null}
      {drawing ? (
        <>
          {/* A drawing surface is its own widget: it needs focus and key/pointer handlers. */}
          {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
          <div
            ref={surface}
            role="application"
            tabIndex={0}
            aria-label="Bereich markieren: Rahmen ziehen oder mit den Pfeiltasten verschieben, Umschalt plus Pfeiltasten ändert die Größe, Enter übernimmt, Escape bricht ab"
            className="absolute inset-0 cursor-crosshair touch-none outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onKeyDown={onKey}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              start.current = point(event);
            }}
            onPointerMove={(event) => {
              if (start.current) setBox(between(start.current, point(event)));
            }}
            onPointerCancel={() => {
              start.current = null;
              setBox(START_BOX);
            }}
            onPointerUp={(event) => {
              if (!start.current) return;
              const dragged = between(start.current, point(event));
              start.current = null;
              if (dragged.w >= MIN_REGION && dragged.h >= MIN_REGION) {
                onRegion({ page, ...dragged });
              } else {
                setBox(START_BOX);
              }
            }}
          />
          {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
          <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 rounded-md bg-background/90 px-2 py-1 text-xs text-foreground shadow">
            <span>Ziehen oder Pfeiltasten, Enter übernimmt</span>
            <button
              type="button"
              onClick={cancel}
              className="rounded px-2 py-0.5 font-medium text-primary hover:bg-primary/10"
            >
              Abbrechen
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
