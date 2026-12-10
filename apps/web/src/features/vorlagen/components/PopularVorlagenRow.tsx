import { sharepicVorlageThumbPath, type SharepicVorlage } from '@gruenerator/contracts';
import { useMemo, useState, type JSX } from 'react';
import { Link } from 'react-router-dom';

import { usePopularVorlagen } from '../hooks/usePopularVorlagen';
import { useVorlageInteractions } from '../hooks/useVorlageInteractions';

import { SharepicVorlageDialog } from './SharepicVorlageDialog';

import { resolveApiAssetUrl } from '@/utils/platform';

const ROW_LIMIT = 10;

/**
 * „Beliebte Vorlagen" at the end of the Studio page: the most liked
 * Grünerator-Vorlagen in one row that scrolls sideways (community and Canva
 * ones live in the Marktplatz).
 */
export function PopularVorlagenRow(): JSX.Element | null {
  const { data } = usePopularVorlagen(ROW_LIMIT);
  const popular = useMemo(() => data ?? [], [data]);
  const ids = useMemo(() => popular.map((p) => p.vorlage.id), [popular]);
  const { cardProps } = useVorlageInteractions(ids);
  const [openCatalog, setOpenCatalog] = useState<SharepicVorlage | null>(null);

  if (popular.length === 0) return null;

  return (
    <section aria-labelledby="beliebte-vorlagen-heading" className="mt-xl">
      <div className="mb-md flex items-baseline justify-between gap-3">
        <h2
          id="beliebte-vorlagen-heading"
          className="text-xl font-semibold text-foreground-heading"
        >
          Beliebte Vorlagen
        </h2>
        <Link
          to="/vorlagen"
          className="shrink-0 text-sm font-semibold whitespace-nowrap text-foreground underline"
        >
          Alle anzeigen
        </Link>
      </div>
      <ul className="m-0 flex list-none gap-4 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {popular.map((p) => (
          <li key={p.vorlage.id} className="shrink-0">
            <button
              type="button"
              aria-label={p.vorlage.titel}
              onClick={() => setOpenCatalog(p.vorlage)}
              className="block cursor-pointer overflow-hidden rounded-xl border border-border bg-transparent p-0 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 motion-reduce:transition-none"
            >
              <img
                src={resolveApiAssetUrl(
                  sharepicVorlageThumbPath(p.vorlage.id, 1, p.vorlage.thumbVersion)
                )}
                alt=""
                loading="lazy"
                className="block h-64 w-auto"
              />
            </button>
          </li>
        ))}
      </ul>

      {openCatalog && (
        <SharepicVorlageDialog
          vorlage={openCatalog}
          onClose={() => setOpenCatalog(null)}
          {...cardProps(openCatalog.id)}
        />
      )}
    </section>
  );
}
