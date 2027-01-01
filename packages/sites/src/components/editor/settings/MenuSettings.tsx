import { SITE_NAV_LABEL_MAX, siteBlocksOf, type SiteNav } from '@gruenerator/contracts';
import { siteCopy } from '@gruenerator/sites-design';
import { Input, Switch } from '@gruenerator/ui';
import { useId } from 'react';

import { useLatestPostsPreview } from '../../../blog/blogApi';
import { useDraft, useDraftActions } from '../../../draft/SiteDraftContext';
import { useSite, useSiteLocale } from '../../../hooks/useSite';

interface MenuEntry {
  key: string;
  label: string;
}

/**
 * The entries the header menu lists, with their default labels: the pages on a site with
 * further pages, else the sections of the home page; then the blog (once an article is live, as
 * in the header) and the contact button.
 * The keys are the ones `sections.nav` stores.
 */
function useMenuEntries(): MenuEntry[] {
  const locale = useSiteLocale();
  const pages = useDraft((d) => d.pages);
  const { site } = useSite();
  const blogLive = useLatestPostsPreview(site?.id ?? '').length > 0;
  const copy = siteCopy(locale);
  const [home, ...rest] = pages;
  const further = rest.filter((page) => !page.hidden);
  const shown = (type: string) =>
    (home?.blocks ?? []).some((block) => block.type === type && !block.hidden);
  const entries: MenuEntry[] =
    further.length > 0
      ? [home!, ...further].map((page, i) => ({
          key: page.id,
          label: i === 0 ? copy.navHome : page.title,
        }))
      : [
          ...(shown('about') ? [{ key: 'about', label: copy.navAbout }] : []),
          ...(shown('themes') ? [{ key: 'themes', label: copy.navThemes }] : []),
          ...(shown('actions') ? [{ key: 'actions', label: copy.navActions }] : []),
        ];
  if (blogLive) {
    entries.push({ key: 'blog', label: copy.blog });
  }
  if (siteBlocksOf(pages).some((block) => block.type === 'contact')) {
    entries.push({ key: 'contact', label: copy.navContact });
  }
  return entries;
}

function EntryRow({
  entry,
  label,
  hidden,
  onLabel,
  onHidden,
}: {
  entry: MenuEntry;
  label: string;
  hidden: boolean;
  onLabel: (next: string) => void;
  onHidden: (next: boolean) => void;
}) {
  const id = useId();
  return (
    <li className="flex items-center gap-3 px-4 py-2">
      <label htmlFor={id} className="sr-only">
        Name des Menüpunkts „{entry.label}“
      </label>
      <Input
        id={id}
        value={label}
        onChange={(e) => onLabel(e.target.value)}
        placeholder={entry.label}
        maxLength={SITE_NAV_LABEL_MAX}
        disabled={hidden}
        className="min-w-0 flex-1"
      />
      <Switch
        aria-label={`„${entry.label}“ im Menü zeigen`}
        checked={!hidden}
        onCheckedChange={(shown) => onHidden(!shown)}
      />
    </li>
  );
}

/** „Menü“: rename or hide the header menu's entries and switch off the contact button's look. */
export function MenuSettings() {
  const entries = useMenuEntries();
  const nav = useDraft((d) => d.nav ?? null);
  const { setField } = useDraftActions();
  const highlightId = useId();
  const labels = nav?.labels ?? {};
  const hidden = nav?.hidden ?? [];
  const update = (patch: Partial<SiteNav>) => setField('nav', { ...nav, ...patch });

  return (
    <div>
      <p className="mb-3 text-sm text-grey-600 dark:text-grey-400">
        Benenne die Punkte im Menü oben auf der Seite um oder blende sie aus. Ein leeres Feld behält
        den Namen aus dem Platzhalter.
      </p>
      <ul className="divide-y divide-grey-200 overflow-hidden rounded-[14px] bg-white shadow-[inset_0_0_0_1px_var(--color-grey-200)] dark:divide-grey-700 dark:bg-grey-900 dark:shadow-[inset_0_0_0_1px_var(--color-grey-700)]">
        {entries.map((entry) => (
          <EntryRow
            key={entry.key}
            entry={entry}
            label={labels[entry.key] ?? ''}
            hidden={hidden.includes(entry.key)}
            onLabel={(next) => update({ labels: { ...labels, [entry.key]: next } })}
            onHidden={(next) =>
              update({
                hidden: next ? [...hidden, entry.key] : hidden.filter((key) => key !== entry.key),
              })
            }
          />
        ))}
      </ul>
      {entries.some((entry) => entry.key === 'contact') && (
        <div className="mt-4 flex items-center gap-3 px-1">
          <span id={highlightId} className="flex-1 font-semibold text-foreground">
            Kontakt hervorheben
          </span>
          <Switch
            aria-labelledby={highlightId}
            checked={nav?.contactHighlight !== false}
            onCheckedChange={(on) => update({ contactHighlight: on })}
          />
        </div>
      )}
    </div>
  );
}
