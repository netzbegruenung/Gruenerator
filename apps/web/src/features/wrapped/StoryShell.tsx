import { Volume2, VolumeX } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { playSound, preloadSounds, setMuted, useMuted } from './sound/sounds';

import './wrapped.css';

/** Sound on or off; remembered across visits. */
function SoundButton() {
  const muted = useMuted();
  return (
    <button
      type="button"
      className="wr-close wr-close--sound"
      aria-pressed={!muted}
      aria-label="Ton"
      onClick={() => {
        setMuted(!muted);
        if (muted) playSound('click');
      }}
    >
      {muted ? <VolumeX aria-hidden="true" size={20} /> : <Volume2 aria-hidden="true" size={20} />}
    </button>
  );
}

/** Closes Wrapped: back where the person came from, or home when the page was opened directly. */
function CloseButton() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <button
      type="button"
      className="wr-close"
      aria-label="Wrapped schließen"
      onClick={() => (location.key !== 'default' ? navigate(-1) : navigate('/'))}
    >
      <span aria-hidden="true">✕</span>
    </button>
  );
}

/** Page frame of every Wrapped screen: own surface tokens, reduced-motion handling, sound and close buttons. */
export function StoryShell({ children }: { children: ReactNode }) {
  useEffect(preloadSounds, []);
  return (
    <MotionConfig reducedMotion="user">
      <div data-wrapped className="wr-root">
        <SoundButton />
        <CloseButton />
        {children}
      </div>
    </MotionConfig>
  );
}

/**
 * While the story loads: the bare surface, no visible text. The data is
 * usually there within a blink, and a title that flashes up and vanishes
 * reads as a glitch. Screen readers still hear that it is loading.
 */
export function StoryLoading() {
  return (
    <StoryShell>
      <main className="wr-message" data-surface="ink" aria-busy="true">
        <p className="sr-only" role="status">
          Wrapped lädt …
        </p>
      </main>
    </StoryShell>
  );
}

/** Empty and error states share one calm screen. */
export function StoryMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <StoryShell>
      <main className="wr-message" data-surface="ink">
        <h1 className="wr-display">{title}</h1>
        {children && <p className="wr-lead">{children}</p>}
      </main>
    </StoryShell>
  );
}
