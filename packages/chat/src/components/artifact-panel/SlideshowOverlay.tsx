'use client';

import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SlideshowOverlayProps {
  slideCount: number;
  renderSlide: (index: number) => Promise<string | null>;
  startIndex: number;
  onClose: () => void;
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
}: SlideshowOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const enteredFullscreen = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(startIndex, 0), Math.max(0, slideCount - 1))
  );
  const [images, setImages] = useState<Record<number, string>>({});
  const [failed, setFailed] = useState<Record<number, boolean>>({});

  const go = useCallback(
    (delta: number) => setIndex((i) => Math.min(Math.max(i + delta, 0), slideCount - 1)),
    [slideCount]
  );

  // Current slide plus the next one, so paging is instant.
  useEffect(() => {
    let cancelled = false;
    for (const i of [index, index + 1]) {
      if (i >= slideCount || images[i]) continue;
      renderSlide(i)
        .then((dataUrl) => {
          if (cancelled) return;
          if (dataUrl) setImages((prev) => ({ ...prev, [i]: dataUrl }));
          else setFailed((prev) => ({ ...prev, [i]: true }));
        })
        .catch(() => {
          if (!cancelled) setFailed((prev) => ({ ...prev, [i]: true }));
        });
    }
    return () => {
      cancelled = true;
    };
    // images is read only to skip finished slides; its updates must not restart renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, slideCount, renderSlide]);

  // Focus in on open, back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rootRef.current?.focus();
    return () => opener?.focus();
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
      } else if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [go]);

  const src = images[index];

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Präsentation"
      tabIndex={-1}
      onClick={() => go(1)}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black outline-none"
    >
      {src ? (
        <img
          src={src}
          alt={`Folie ${index + 1} von ${slideCount}`}
          aria-label={`Folie ${index + 1} von ${slideCount}`}
          className="max-h-full max-w-full object-contain"
        />
      ) : failed[index] ? (
        <p className="text-sm text-white/80">Folie konnte nicht gerendert werden.</p>
      ) : (
        <Loader2 className="size-8 animate-spin text-white/70" aria-label="Rendere Folie" />
      )}
    </div>,
    document.body
  );
}
