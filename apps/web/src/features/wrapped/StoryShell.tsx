import { MotionConfig } from 'motion/react';
import { type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import './wrapped.css';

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

/** Page frame of every Wrapped screen: own surface tokens, reduced-motion handling, close button. */
export function StoryShell({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <div data-wrapped className="wr-root">
        <CloseButton />
        {children}
      </div>
    </MotionConfig>
  );
}

/** Loading, empty and error states share one calm screen. */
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
