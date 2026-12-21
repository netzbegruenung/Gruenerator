import {
  buildSitePreviewSnapshot,
  SITE_CREATED_EVENT,
  SITE_SKETCH_EVENT,
  type SiteCreatedEventDetail,
  type SiteSketchEventDetail,
  type SiteSketchQuestion,
} from '@gruenerator/contracts';
import { useEffect, useMemo, useState } from 'react';
import { FiPause, FiPlay } from 'react-icons/fi';

import { useSiteByHandle } from '../hooks/useSite';
import { SitePreviewFrame } from '../preview/SitePreviewFrame';

import { DraftPage, type DraftFacts } from './DraftPage';
import { PixelGame } from './PixelGame';

const NO_FACTS: DraftFacts = {
  handle: null,
  name: null,
  about: null,
  themes: null,
  hero: null,
  photo: '',
  blog: null,
};

/** What a `site_skizze` call adds to the sketch; a field it leaves out stays as it was. */
function withSketch(prev: DraftFacts, s: SiteSketchEventDetail): DraftFacts {
  return {
    ...prev,
    ...(s.adresse ? { handle: s.adresse.toLowerCase() } : {}),
    ...(s.name ? { name: s.name } : {}),
    ...(s.ueber ? { about: s.ueber } : {}),
    ...(s.themen?.length ? { themes: s.themen } : {}),
    ...(s.kopf ? { hero: s.kopf } : {}),
    ...(s.blog !== undefined ? { blog: s.blog ? 'cards' : 'none' } : {}),
  };
}

export interface CreatorSketch {
  facts: DraftFacts;
  /** Until the first sketch there is nothing to draw: the phone plays a game meanwhile. */
  sketched: boolean;
  /** Each sketch call says what is being asked now; one without a question ends the choice. */
  question: SiteSketchQuestion | null;
  /** The address of the Website once it was created. */
  created: string | null;
}

/**
 * What the creator's chat has told the phone so far, from the window events its tool cards
 * fire (`SITE_SKETCH_EVENT`, `SITE_CREATED_EVENT`). The web creator and the app's preview page
 * read the same events, so there is one way the phone learns anything.
 */
export function useCreatorSketch(): CreatorSketch {
  const [state, setState] = useState<CreatorSketch>({
    facts: NO_FACTS,
    sketched: false,
    question: null,
    created: null,
  });
  useEffect(() => {
    const onSketch = (e: Event) => {
      const sketch = (e as CustomEvent<SiteSketchEventDetail>).detail;
      setState((prev) => ({
        ...prev,
        facts: withSketch(prev.facts, sketch),
        sketched: true,
        question: sketch.frage ?? null,
      }));
    };
    const onCreated = (e: Event) => {
      const { adresse } = (e as CustomEvent<SiteCreatedEventDetail>).detail;
      setState((prev) => ({ ...prev, created: adresse }));
    };
    window.addEventListener(SITE_SKETCH_EVENT, onSketch);
    window.addEventListener(SITE_CREATED_EVENT, onCreated);
    return () => {
      window.removeEventListener(SITE_SKETCH_EVENT, onSketch);
      window.removeEventListener(SITE_CREATED_EVENT, onCreated);
    };
  }, []);
  return state;
}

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

/**
 * What the phone shows: a game before the first sketch, then the sketch, then the created
 * Website. `onLoaded` fires once the created Website is on screen.
 */
export function CreatePhone({
  sketch,
  firstName,
  publicOrigin,
  paused,
  onLoaded,
}: {
  sketch: CreatorSketch;
  firstName: string | null;
  publicOrigin: string | null;
  paused: boolean;
  onLoaded: () => void;
}) {
  if (sketch.created) return <CreatedSite handle={sketch.created} onLoaded={onLoaded} />;
  if (!sketch.sketched) return <PixelGame paused={paused} firstName={firstName} />;
  return <DraftPage facts={sketch.facts} publicOrigin={publicOrigin} focus={sketch.question} />;
}
