import {
  buildSitePreviewSnapshot,
  SITE_CHOICE_EVENT,
  SITE_CREATED_EVENT,
  SITE_SKETCH_EVENT,
  type SiteChoiceEventDetail,
  type SiteCreatedEventDetail,
  type SiteSketchEventDetail,
  type SiteSketchQuestion,
} from '@gruenerator/contracts';
import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { FiPause, FiPlay } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { useSiteByHandle } from '../hooks/useSite';
import { SitePreviewFrame } from '../preview/SitePreviewFrame';
import { useAuth, useSitesPaths } from '../SitesContext';

import { CreateLayout } from './CreateLayout';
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

/**
 * Ja/Nein under the phone on wide screens (narrow ones get them above the composer): a tap
 * answers the question in the chat, as if typed.
 */
function YesNo() {
  const answer = (text: string) => {
    const detail: SiteChoiceEventDetail = { text };
    window.dispatchEvent(new CustomEvent(SITE_CHOICE_EVENT, { detail }));
  };
  const button =
    'cursor-pointer rounded-full border-0 px-6 py-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
  return (
    <div className="site-create__in hidden gap-3 lg:flex">
      <button
        type="button"
        className={`${button} bg-primary-600 text-white hover:bg-primary-600/90`}
        onClick={() => answer('Ja')}
      >
        Ja
      </button>
      <button
        type="button"
        className={`${button} bg-background text-foreground hover:bg-primary/5`}
        onClick={() => answer('Nein')}
      >
        Nein
      </button>
    </div>
  );
}

/** Pauses the empty phone's game; with reduced motion it starts paused. */
function PauseButton({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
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

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The new Website as stored, rendered like its preview in the editor. */
function CreatedSite({ handle, onLoaded }: { handle: string; onLoaded: () => void }) {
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
 * The creator with the app's own chat (handed in as `CreatePanel`): the model leads the
 * conversation, draws what it learns on the phone and creates the Website; the phone then
 * shows it, and the chat steps aside.
 */
export function AgentCreate({
  Panel,
  publicOrigin,
  onBack,
}: {
  Panel: ComponentType;
  publicOrigin: string | null;
  onBack?: (() => void) | undefined;
}) {
  const navigate = useNavigate();
  const paths = useSitesPaths();
  const { user } = useAuth();
  const firstName = user?.display_name?.trim().split(/\s+/)[0] ?? null;
  const [facts, setFacts] = useState<DraftFacts>(NO_FACTS);
  // Each sketch call says what is being asked now; one without a question ends the choice.
  const [question, setQuestion] = useState<SiteSketchQuestion | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  // Until the first sketch there is nothing to draw: the phone plays a game meanwhile.
  const [sketched, setSketched] = useState(false);
  const [paused, setPaused] = useState(prefersReducedMotion);

  useEffect(() => {
    const onSketch = (e: Event) => {
      const sketch = (e as CustomEvent<SiteSketchEventDetail>).detail;
      setFacts((prev) => withSketch(prev, sketch));
      setSketched(true);
      setQuestion(sketch.frage ?? null);
    };
    const onCreated = (e: Event) =>
      setCreated((e as CustomEvent<SiteCreatedEventDetail>).detail.adresse);
    window.addEventListener(SITE_SKETCH_EVENT, onSketch);
    window.addEventListener(SITE_CREATED_EVENT, onCreated);
    return () => {
      window.removeEventListener(SITE_SKETCH_EVENT, onSketch);
      window.removeEventListener(SITE_CREATED_EVENT, onCreated);
    };
  }, []);

  const markShown = useMemo(() => () => setShown(true), []);

  return (
    <CreateLayout
      conversation={
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Panel />
        </div>
      }
      page={
        created ? (
          <CreatedSite handle={created} onLoaded={markShown} />
        ) : !sketched ? (
          <PixelGame paused={paused} firstName={firstName} />
        ) : (
          <DraftPage facts={facts} publicOrigin={publicOrigin} focus={question} />
        )
      }
      done={shown}
      talking={sketched}
      below={
        created ? null : !sketched ? (
          <PauseButton paused={paused} onToggle={() => setPaused((p) => !p)} />
        ) : question ? (
          <YesNo key={question} />
        ) : null
      }
      onOpenEditor={() => {
        if (created) void navigate(paths.site(created), { replace: true });
      }}
      onBack={onBack}
    />
  );
}
