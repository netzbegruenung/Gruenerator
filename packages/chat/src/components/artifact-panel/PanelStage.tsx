'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { SharepicRegion } from '@gruenerator/contracts';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';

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
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto p-4">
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
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The stage image with „Bereich markieren“: while `drawing`, a drag on the image
 * becomes a region normalised to the slide (origin top left). A saved region is
 * drawn as a rectangle on its own slide only. Escape cancels and is
 * `preventDefault`ed — the panel header leaves fullscreen on a free Escape.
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
  const [preview, setPreview] = useState<Omit<SharepicRegion, 'page'> | null>(null);

  useEffect(() => {
    if (!drawing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      start.current = null;
      setPreview(null);
      onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawing, onCancel]);

  const point = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };
  };
  const between = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  });

  const shown = preview ?? (region && region.page === page ? region : null);

  return (
    <div className="relative inline-flex max-h-full max-w-full">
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
        <div
          role="application"
          aria-label="Bereich markieren: mit Maus oder Finger einen Rahmen aufziehen, Escape bricht ab"
          className="absolute inset-0 cursor-crosshair touch-none"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture?.(event.pointerId);
            start.current = point(event);
            setPreview(null);
          }}
          onPointerMove={(event) => {
            if (start.current) setPreview(between(start.current, point(event)));
          }}
          onPointerUp={(event) => {
            if (!start.current) return;
            const box = between(start.current, point(event));
            start.current = null;
            setPreview(null);
            if (box.w >= MIN_REGION && box.h >= MIN_REGION) onRegion({ page, ...box });
          }}
        />
      ) : null}
    </div>
  );
}
