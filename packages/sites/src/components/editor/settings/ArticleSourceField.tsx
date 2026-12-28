import { type SiteFormatPatch, type SiteLinksFormat } from '@gruenerator/contracts';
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
  const sources = (sites ?? []).filter(
    (site) => site.id !== siteId && site.has_posts === true && site.role !== 'viewer'
  );
  // A source someone else set stays chosen, though it is not one of this person's.
  const foreign = value !== '' && !sources.some((site) => site.id === value);
  return (
    <div className={`${CARD} mb-6 px-4 py-3`}>
      <div className="flex min-h-11 items-center gap-3">
        <span id={`${id}-live`} className="min-w-0 flex-1 font-semibold text-foreground">
          Neue Artikel zeigen
        </span>
        <Switch
          aria-labelledby={`${id}-live`}
          checked={live}
          onCheckedChange={(next) => onChange({ live: next })}
        />
      </div>
      {live && (
        <div className="mt-2">
          <label htmlFor={`${id}-source`} className="mb-1.5 block text-sm font-medium">
            Artikel aus
          </label>
          <select
            id={`${id}-source`}
            value={value}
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
        </div>
      )}
    </div>
  );
}
