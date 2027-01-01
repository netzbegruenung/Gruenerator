import { buildSitePreviewSnapshot } from '@gruenerator/contracts';
import { useEffect, useMemo } from 'react';
import { FiPause, FiPlay } from 'react-icons/fi';

import { useSiteByHandle } from '../hooks/useSite';
import { SitePreviewFrame } from '../preview/SitePreviewFrame';

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Pauses the empty phone's game; with reduced motion it starts paused. */
export function PauseButton({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  const Icon = paused ? FiPlay : FiPause;
  return (
    <button
      type="button"
      aria-label={paused ? 'Spiel fortsetzen' : 'Spiel pausieren'}
      className="absolute right-2 bottom-2 flex size-11 sm:right-4 sm:bottom-4 cursor-pointer items-center justify-center rounded-full border border-foreground/25 bg-transparent text-foreground-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      onClick={onToggle}
    >
      <Icon className="size-[18px]" aria-hidden="true" />
    </button>
  );
}

/** The new Website as stored, rendered like its preview in the editor. */
export function CreatedSite({ handle, onLoaded }: { handle: string; onLoaded: () => void }) {
  const { site, locale } = useSiteByHandle(handle);
  const snapshot = useMemo(
    () => (site && locale ? buildSitePreviewSnapshot(site, locale) : null),
    [site, locale]
  );
  useEffect(() => {
    if (snapshot) onLoaded();
  }, [snapshot, onLoaded]);
  if (!snapshot) return null;
  return (
    <SitePreviewFrame
      snapshot={snapshot}
      handle={handle}
      title="Deine neue Website"
      className="site-create__in block h-full w-full border-0"
    />
  );
}
