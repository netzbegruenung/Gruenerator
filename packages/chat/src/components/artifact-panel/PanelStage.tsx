'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import type { ReactNode } from 'react';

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
