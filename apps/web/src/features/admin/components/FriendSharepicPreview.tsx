import { type SharepicVariant } from '@gruenerator/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Vorschau eines Friend-Entwurfs: zeichnet die erste Folie erst, wenn die Karte in
 * der Nähe des Sichtfelds liegt; bis dahin und bei einem Fehler steht `fallback`.
 */
export function FriendSharepicPreview({
  variant,
  fallback,
}: {
  variant: SharepicVariant;
  fallback: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    import('./friendSharepicRender')
      .then((m) => m.renderFriendSharepic(variant))
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        // Fällt auf die Textkarte zurück.
      });
    return () => {
      cancelled = true;
    };
  }, [near, variant]);

  return (
    <div ref={ref}>
      {src ? (
        <img
          src={src}
          alt={variant.altText ?? 'Sharepic-Entwurf'}
          className="w-full rounded-lg shadow-sm"
        />
      ) : (
        fallback
      )}
    </div>
  );
}
