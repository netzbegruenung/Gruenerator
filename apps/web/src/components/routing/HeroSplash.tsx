import { type ReactNode, useState } from 'react';

import { getHeroShell, useContinuedHeroAnimations } from '../../lib/heroShell';

/**
 * Keeps the hero shell from index.html on screen while the session answer or the
 * route chunk is still on its way; `fallback` where no shell was shown.
 */
const HeroSplash = ({ fallback }: { fallback: ReactNode }) => {
  const [shell] = useState(getHeroShell);
  useContinuedHeroAnimations();
  if (!shell) return fallback;
  return (
    <>
      <div role="status" className="sr-only">
        Wird geladen
      </div>
      <div
        className="hero-shell"
        data-path={shell.path}
        aria-hidden="true"
        inert
        // Our own markup, taken from the templates in index.html.
        dangerouslySetInnerHTML={{ __html: shell.html }}
      />
    </>
  );
};

export default HeroSplash;
