import { marketplaceHref } from '@gruenerator/shared/marketplace';
import { type JSX } from 'react';
import { Link } from 'react-router-dom';

import { templateImageSrc } from '../../marketplace/kindViews';
import { useCanvaVorlagen } from '../hooks/useCanvaVorlagen';

const ROW_LIMIT = 10;

/**
 * „Oder lieber mit Canva?" below „Beliebte Vorlagen" on the Studio page: the
 * most liked Marktplatz-Vorlagen that open in Canva. A card opens the item in
 * the Marktplatz; „Alle anzeigen" opens its Canva collection.
 */
export function CanvaVorlagenRow(): JSX.Element | null {
  const { data } = useCanvaVorlagen(ROW_LIMIT);
  const items = data ?? [];

  if (items.length === 0) return null;

  return (
    <section aria-labelledby="canva-vorlagen-heading" className="mt-xl">
      <div className="mb-md flex items-baseline justify-between gap-3">
        <h2 id="canva-vorlagen-heading" className="text-xl font-semibold text-foreground-heading">
          Oder lieber mit Canva?
        </h2>
        <Link
          to={marketplaceHref({ collection: 'canva' })}
          className="shrink-0 text-sm font-semibold whitespace-nowrap text-foreground underline"
        >
          Alle anzeigen
        </Link>
      </div>
      <ul className="m-0 flex list-none gap-4 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => {
          const src = templateImageSrc({
            url: item.thumbnailUrl,
            thumbUrl: item.template.thumbUrl,
          });
          return (
            <li key={item.ref} className="shrink-0">
              <Link
                to={marketplaceHref({ item: { kind: 'template', ref: item.ref } })}
                aria-label={item.title}
                className="block overflow-hidden rounded-xl border border-border transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 motion-reduce:transition-none"
              >
                {src ? (
                  <img src={src} alt="" loading="lazy" className="block h-64 w-auto" />
                ) : (
                  <span className="flex h-64 w-48 items-center justify-center p-4 text-center text-sm text-foreground">
                    {item.title}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
