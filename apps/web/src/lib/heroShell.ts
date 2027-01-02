import { useLayoutEffect } from 'react';

/**
 * The top of `/` or `/login` that an inline script in `index.html` put on screen
 * before the bundle arrived (#5891). Unset on every other first page, and where
 * that script kept the neutral app shell.
 */
interface HeroShell {
  path: string;
  html: string;
  /** On the document timeline, where the shell's CSS animations started. */
  shownAt: number | null;
}

declare global {
  interface Window {
    __gruenHeroShell?: HeroShell;
  }
}

export const getHeroShell = (): HeroShell | null => {
  const shell = window.__gruenHeroShell;
  return shell?.path === window.location.pathname ? shell : null;
};

const HERO_ANIMATIONS = new Set(['sp-sunrise-in', 'lp-sunrise-in', 'sp-bob']);

/** Lets the hero's CSS animations run on from the shell instead of starting over. */
export function useContinuedHeroAnimations(): void {
  useLayoutEffect(() => {
    const shownAt = getHeroShell()?.shownAt;
    if (shownAt == null) return;
    for (const animation of document.getAnimations()) {
      if (animation instanceof CSSAnimation && HERO_ANIMATIONS.has(animation.animationName)) {
        animation.startTime = shownAt;
      }
    }
  }, []);
}
