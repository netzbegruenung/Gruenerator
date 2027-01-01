'use client';

import { useAnnouncement } from '@gruenerator/ui';
import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SlideshowOverlayProps {
  slideCount: number;
  renderSlide: (index: number) => Promise<string | null>;
  startIndex: number;
  onClose: () => void;
  /** Where focus goes on close; the opener may be a menu item that is gone by then. */
  returnFocusTo?: () => HTMLElement | null;
}

/**
 * Full-window slideshow over the rendered slides of a carousel. Goes native
 * fullscreen when the browser allows it, otherwise stays a fixed overlay.
 */
export function SlideshowOverlay({
  slideCount,
  renderSlide,
  startIndex,
  onClose,
  returnFocusTo,
}: SlideshowOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const enteredFullscreen = useRef(false);
  const onCloseRef = useRef(onClose);
  const returnFocusRef = useRef(returnFocusTo);
  useEffect(() => {
    onCloseRef.current = onClose;
    returnFocusRef.current = returnFocusTo;
  });
  const requested = useRef(new Map<number, number>());
  const generation = useRef(0);
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(startIndex, 0), Math.max(0, slideCount - 1))
  );
  const [images, setImages] = useState<Record<number, string>>({});
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  useAnnouncement(`Folie ${index + 1} von ${slideCount}`);

  const go = useCallback(
    (delta: number) => setIndex((i) => Math.min(Math.max(i + delta, 0), slideCount - 1)),
    [slideCount]
  );

  // New renderer (pages edited): drop everything rendered for the old one.
  useEffect(() => {
    generation.current += 1;
    requested.current.clear();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cache belongs to one renderer; reset when it changes
    setImages({});
    setFailed({});
  }, [renderSlide]);

  // Current slide plus the next one. Each index is requested once, with one retry.
  useEffect(() => {
    const gen = generation.current;
    const request = (i: number) => {
      const attempts = requested.current.get(i) ?? 0;
      if (attempts >= 2) return;
      requested.current.set(i, attempts + 1);
      const fail = () => {
        if (gen !== generation.current) return;
        if ((requested.current.get(i) ?? 0) < 2) request(i);
        else setFailed((prev) => ({ ...prev, [i]: true }));
      };
      renderSlide(i)
        .then((dataUrl) => {
          if (gen !== generation.current) return;
          if (dataUrl) setImages((prev) => ({ ...prev, [i]: dataUrl }));
          else fail();
        })
        .catch(fail);
    };
    for (const i of [index, index + 1]) {
      if (i < slideCount && !requested.current.has(i)) request(i);
    }
  }, [index, slideCount, renderSlide]);

  // Focus in on open, back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rootRef.current?.focus();
    return () => (returnFocusRef.current?.() ?? opener)?.focus();
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (root?.requestFullscreen) {
      root
        .requestFullscreen()
        .then(() => {
          enteredFullscreen.current = true;
        })
        .catch(() => {
          // stays a fixed full-window overlay
        });
    }
    const onFullscreenChange = () => {
      if (enteredFullscreen.current && !document.fullscreenElement) onCloseRef.current();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (document.fullscreenElement && document.exitFullscreen) {
        enteredFullscreen.current = false;
        // swallow-ok: cleanup on unmount; the overlay is gone either way.
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  // Capture phase + preventDefault: the panel header's own Escape listener
  // (leave panel fullscreen) must not see this key press.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === 'Tab') {
        // aria-modal: nothing else to tab to, keep focus on the dialog
        event.preventDefault();
        rootRef.current?.focus();
      } else if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      const root = rootRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) root.focus();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [go]);

  const src = images[index];

  return createPortal(
    // Keyboard paging lives on the document listener above; the click is a pointer shortcut.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Präsentation"
      tabIndex={-1}
      onClick={(event) => {
        event.stopPropagation();
        go(1);
      }}
      className="fixed inset-0 z-[1010] flex items-center justify-center bg-black outline-none"
    >
      {src ? (
        <img
          src={src}
          alt={`Folie ${index + 1} von ${slideCount}`}
          className="max-h-full max-w-full object-contain"
        />
      ) : failed[index] ? (
        // contrast-ok: on the bg-black slideshow stage, white/80 is about 13:1
        <p className="text-sm text-white/80">Folie konnte nicht gerendert werden.</p>
      ) : (
        // contrast-ok: on the bg-black slideshow stage, white/70 is above 9:1
        <Loader2 className="size-8 animate-spin text-white/70" aria-label="Rendere Folie" />
      )}
    </div>,
    document.body
  );
}
