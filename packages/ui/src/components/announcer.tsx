/**
 * The one place that tells screen readers about status changes (WCAG 4.1.3).
 *
 * `<Announcer />` is mounted once at the app root and renders two empty,
 * visually hidden live regions. Anything — a component, a store, a stream
 * handler — calls `announce()`; no component keeps its own live region for
 * transient messages any more.
 *
 * Why the regions are always mounted and start empty: screen readers only
 * announce CHANGES to a live region that already existed. A region that mounts
 * together with its text (the usual "render <p aria-live> when done") is read
 * by some screen readers and silently skipped by others.
 *
 * Why the clear-then-set: setting the same text twice ("Antwort fertig" after
 * two turns) is no change, so nothing would be read the second time.
 */

import { useEffect, useRef } from 'react';

type Politeness = 'polite' | 'assertive';

const regions: Record<Politeness, HTMLElement | null> = { polite: null, assertive: null };
const pending: Record<Politeness, number | null> = { polite: null, assertive: null };

/** Delay between clearing and setting the text; long enough for NVDA/VoiceOver to see two changes. */
const REANNOUNCE_DELAY_MS = 50;

/**
 * Announce a short status message. `polite` waits until the screen reader is
 * idle (progress, success); `assertive` interrupts (errors the person must act
 * on). Without a mounted `<Announcer />` (tests, embeds) this is a no-op.
 */
export function announce(message: string, politeness: Politeness = 'polite'): void {
  const region = regions[politeness];
  const text = message.trim();
  if (!region || !text) return;
  const previous = pending[politeness];
  if (previous !== null) window.clearTimeout(previous);
  region.textContent = '';
  pending[politeness] = window.setTimeout(() => {
    region.textContent = text;
    pending[politeness] = null;
  }, REANNOUNCE_DELAY_MS);
}

/**
 * Announce `message` whenever it changes — the hook form of a component's own
 * live region; an empty message says nothing. `polite` behaves like
 * `role="status"`: the first value is not read. `assertive` behaves like
 * `role="alert"`, which screen readers read when it is inserted: an error the
 * component already holds on mount is announced, because callers usually
 * render it only once there is an error (same as FieldError).
 */
export function useAnnouncement(message: string, politeness: Politeness = 'polite'): void {
  const previous = useRef(politeness === 'assertive' ? '' : message);
  useEffect(() => {
    if (message === previous.current) return;
    previous.current = message;
    announce(message, politeness);
  }, [message, politeness]);
}

function register(politeness: Politeness) {
  return (node: HTMLDivElement | null) => {
    regions[politeness] = node;
    return () => {
      if (regions[politeness] === node) regions[politeness] = null;
    };
  };
}

export function Announcer() {
  return (
    <>
      <div
        ref={register('polite')}
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-announcer="polite"
      />
      <div
        ref={register('assertive')}
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
        data-announcer="assertive"
      />
    </>
  );
}
