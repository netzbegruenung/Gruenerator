import * as React from 'react';

/**
 * Hover/focus content that meets WCAG 1.4.13 (content on hover or focus):
 *
 * - hoverable: closing is delayed, so the pointer can cross the gap from the
 *   trigger onto the content (call `keep` from the content's mouseenter);
 * - dismissible: Escape hides it without moving the pointer or focus, until
 *   the next `show`;
 * - persistent: it stays until the pointer or focus leaves, or Escape.
 *
 * `K` identifies what is shown — a region id on a map, or `true` for a
 * single tooltip.
 */
export function useDismissibleHover<K>(closeDelayMs = 150) {
  const [active, setActive] = React.useState<K | null>(null);
  const [dismissed, setDismissed] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const keep = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const show = React.useCallback(
    (key: K) => {
      keep();
      setDismissed(false);
      setActive(key);
    },
    [keep]
  );

  const hide = React.useCallback(() => {
    keep();
    setActive(null);
  }, [keep]);

  const scheduleHide = React.useCallback(() => {
    keep();
    timer.current = setTimeout(() => setActive(null), closeDelayMs);
  }, [keep, closeDelayMs]);

  React.useEffect(() => keep, [keep]);

  const visible = dismissed ? null : active;
  React.useEffect(() => {
    if (visible === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDismissed(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  return { active: visible, show, keep, hide, scheduleHide };
}
