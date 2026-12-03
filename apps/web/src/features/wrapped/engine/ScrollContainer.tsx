/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0),
 * simplified: one slide per screen, moved by wheel, keys, swipe or button; no
 * reading mode and no hash deep links.
 */
import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { playSound } from '../sound/sounds';

import { ProgressSegments } from './ProgressSegments';
import { boundedTarget, isChapterCut, WheelGesture } from './slide-navigation';
import { type SlideSectionProps } from './SlideSection';
import { StoryContext } from './StoryContext';
import { SurfaceFlood, type SurfaceFloodRef } from './SurfaceFlood';
import { surfaceForSlide } from './surfaces';

const SWIPE_PX = 50;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export function ScrollContainer({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const flood = useRef<SurfaceFloodRef>(null);
  const [index, setIndex] = useState(0);

  const slides = useMemo(
    () =>
      Children.toArray(children).filter((child): child is ReactElement<SlideSectionProps> =>
        isValidElement<SlideSectionProps>(child)
      ),
    [children]
  );
  const ids = slides.map((slide) => slide.props.id);
  const blocked = slides.map((slide) => slide.props.forwardBlocked === true);
  const count = ids.length;
  const current = Math.min(index, Math.max(0, count - 1));
  const activeId = ids[current] ?? '';

  // Handlers read the latest values through a ref, so listeners bind once.
  const latest = useRef({ current, blocked, ids });
  useLayoutEffect(() => {
    latest.current = { current, blocked, ids };
  });
  const userMoved = useRef(false);

  const go = useCallback((requested: number) => {
    const { current: from, blocked: gates, ids: all } = latest.current;
    const target = boundedTarget(from, requested, gates);
    if (target === from) return;
    userMoved.current = true;
    // Leaving the cover starts the story; every other move is a page turn.
    playSound(from === 0 ? 'start' : 'whoosh');
    if (!prefersReducedMotion() && isChapterCut(all[from], all[target])) {
      flood.current?.play(surfaceForSlide(all[from]), surfaceForSlide(all[target]), {
        x: window.innerWidth / 2,
        y: window.innerHeight * 0.85,
      });
    }
    setIndex(target);
  }, []);

  const next = useCallback(() => go(latest.current.current + 1), [go]);
  const previous = useCallback(() => go(latest.current.current - 1), [go]);
  // A quiz asks to move on from its own slide; stale once the reader has left it.
  const nextFrom = useCallback(
    (fromId: string) => {
      if (latest.current.ids[latest.current.current] === fromId) next();
    },
    [next]
  );

  // Scroll to the active slide; a resize snaps back without animation.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const snap = (behavior: ScrollBehavior) =>
      container.scrollTo?.({ top: current * container.clientHeight, behavior });
    snap(userMoved.current && !prefersReducedMotion() ? 'smooth' : 'instant');
    const resize = new ResizeObserver(() => snap('instant'));
    resize.observe(container);
    return () => resize.disconnect();
  }, [current]);

  // Hand focus to the arriving slide so tab order continues from it.
  useEffect(() => {
    if (!userMoved.current) return;
    const control = document.activeElement;
    const container = containerRef.current;
    if (
      control instanceof HTMLElement &&
      container?.contains(control) &&
      control.closest('[inert]')
    ) {
      container
        .querySelector<HTMLElement>(`[data-slide-id="${activeId}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [activeId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const gesture = new WheelGesture();
    let touchY: number | null = null;

    /** A slide taller than the screen scrolls itself first. */
    const scrollsInside = (direction: number, target: EventTarget | null) => {
      const section =
        target instanceof Element ? target.closest<HTMLElement>('[data-slide-id]') : null;
      if (!section || section.scrollHeight <= section.clientHeight + 2) return false;
      return direction > 0
        ? section.scrollTop + section.clientHeight < section.scrollHeight - 2
        : section.scrollTop > 2;
    };

    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (scrollsInside(Math.sign(event.deltaY), event.target)) return;
      event.preventDefault();
      const direction = gesture.push(event.deltaY, performance.now());
      if (direction) go(latest.current.current + direction);
    };
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const control = (event.target as HTMLElement).closest(
        'button, input, textarea, select, a, [contenteditable="true"], [role="dialog"]'
      );
      // An answered quiz option is aria-disabled and keeps focus: keys move on from there.
      if (control && control.getAttribute('aria-disabled') !== 'true') return;
      const direction = ['ArrowDown', 'PageDown', ' '].includes(event.key)
        ? event.shiftKey
          ? -1
          : 1
        : ['ArrowUp', 'PageUp'].includes(event.key)
          ? -1
          : 0;
      if (!direction) return;
      event.preventDefault();
      if (!event.repeat) go(latest.current.current + direction);
    };
    const touchStart = (event: TouchEvent) => {
      touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
    };
    const touchEnd = (event: TouchEvent) => {
      if (touchY === null) return;
      const dy = touchY - event.changedTouches[0].clientY;
      touchY = null;
      if (Math.abs(dy) < SWIPE_PX || scrollsInside(Math.sign(dy), event.target)) return;
      go(latest.current.current + Math.sign(dy));
    };

    container.addEventListener('wheel', wheel, { passive: false });
    document.addEventListener('keydown', key);
    container.addEventListener('touchstart', touchStart, { passive: true });
    container.addEventListener('touchend', touchEnd);
    return () => {
      container.removeEventListener('wheel', wheel);
      document.removeEventListener('keydown', key);
      container.removeEventListener('touchstart', touchStart);
      container.removeEventListener('touchend', touchEnd);
    };
  }, [go]);

  const surface = surfaceForSlide(activeId);
  const canAdvance = !blocked[current] && current < count - 1;

  return (
    <StoryContext value={{ activeId, next: nextFrom }}>
      <div className="wr-shell">
        <div
          ref={containerRef}
          className="wr-scroll"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Safari needs an explicit keyboard target.
          tabIndex={0}
          role="region"
          aria-label="Wrapped-Folien"
        >
          {children}
        </div>
        <SurfaceFlood ref={flood} />
        <ProgressSegments index={current} count={count} surface={surface} />
        <span className="sr-only" role="status" aria-live="polite">
          Folie {current + 1} von {count}
        </span>
        <div className="wr-nav" data-surface={surface}>
          {current > 0 && (
            <button type="button" className="wr-button wr-button--ghost" onClick={previous}>
              Zurück
            </button>
          )}
          {current > 0 && canAdvance && (
            <button
              type="button"
              className="wr-button"
              onClick={next}
              aria-label="Weiter zur nächsten Folie"
            >
              Weiter
            </button>
          )}
        </div>
      </div>
    </StoryContext>
  );
}
