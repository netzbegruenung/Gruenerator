import { articleSources, type SiteFormatPatch, type SiteLinksFormat } from '@gruenerator/contracts';
import { Switch } from '@gruenerator/ui';
import { useId } from 'react';

import { useSiteList } from '../../../hooks/useSite';

import { CARD } from './SettingsRow';

/** Whether a link page shows new articles, and whose: its own, or another site one may edit. */
export function ArticleSourceField({
  format,
  siteId,
  onChange,
}: {
  format: SiteLinksFormat;
  siteId: string;
  onChange: (patch: SiteFormatPatch) => void;
}) {
  const { sites } = useSiteList();
  const id = useId();
  const live = format.live !== false;
  const value = format.postsFrom ?? '';
  const chosen = (sites ?? []).find((site) => site.id === value);
  const usable = articleSources(sites ?? []).filter((site) => site.id !== siteId);
  // The chosen one stays in the list, also while it is offline or someone else's.
  const sources = chosen && !usable.includes(chosen) ? [...usable, chosen] : usable;
  const foreign = value !== '' && !chosen;
  const offline = chosen?.is_published === false;
  return (
    <div className={`${CARD} mb-6 px-4 py-3`}>
      <div className="flex min-h-11 items-center gap-3">
        <span id={`${id}-live`} className="min-w-0 flex-1 font-semibold text-foreground">
          Neue Artikel zeigen
        </span>
        <Switch
          aria-labelledby={`${id}-live`}
          aria-describedby={live ? `${id}-hint` : undefined}
          checked={live}
          onCheckedChange={(next) => onChange({ live: next })}
        />
      </div>
      {live && (
        <div className="mt-2">
          <p id={`${id}-hint`} className="mt-0 mb-3 text-xs text-grey-600 dark:text-grey-400">
            Sobald es Artikel gibt, stehen sie groß auf der Seite, darunter{' '}
            {format.design === 'plakat' ? 'nur der erste Link' : 'nur die ersten zwei Links'}.
          </p>
          <label htmlFor={`${id}-source`} className="mb-1.5 block text-sm font-medium">
            Artikel aus
          </label>
          <select
            id={`${id}-source`}
            value={value}
            aria-describedby={offline ? `${id}-offline` : undefined}
            onChange={(e) => onChange({ postsFrom: e.target.value })}
            className="min-h-11 w-full rounded-md border border-grey-300 bg-background-pure px-2 text-foreground focus-visible:outline-2 focus-visible:outline-primary-600 dark:border-grey-700"
          >
            <option value="">Diese Seite</option>
            {sources.map((site) => (
              <option key={site.id} value={site.id}>
                {site.site_title.trim() || site.subdomain}
              </option>
            ))}
            {foreign && <option value={value}>Andere Website</option>}
          </select>
          {offline && (
            <p id={`${id}-offline`} className="mt-1 mb-0 text-sm text-foreground">
              Diese Website ist nicht veröffentlicht. Bis dahin zeigt deine Seite nur die festen
              Links.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
