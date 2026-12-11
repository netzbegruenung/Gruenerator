import { pageLinkTarget, sitePageLink, type SiteDraft } from '@gruenerator/contracts';

/** Link targets offered next to every button link: in-page anchors and the member page. */
export const LINK_SUGGESTIONS = [
  { label: 'Spenden', link: '#spenden' },
  { label: 'Newsletter', link: '#newsletter' },
  { label: 'Mitglied werden', link: 'https://gruene.de/mitglied-werden' },
  { label: 'Kontakt', link: '#kontakt' },
];

type Pages = SiteDraft['pages'];

/** The fixed targets plus every further page that goes online (a hidden page is no target). */
export function linkSuggestionsFor(pages: Pages): { label: string; link: string }[] {
  return [
    ...LINK_SUGGESTIONS,
    ...pages
      .slice(1)
      .filter((page) => page.hidden !== true)
      .map((page) => ({
        label: `Unterseite: ${page.title.trim() || 'Ohne Titel'}`,
        link: sitePageLink(page.id),
      })),
  ];
}

/** What a link field shows: a `page:` link by the page's title, any other value as it is. */
export function linkDisplayValue(link: string, pages: Pages): string {
  const pageId = pageLinkTarget(link);
  if (pageId === null) return link;
  const page = pages.find((entry) => entry.id === pageId);
  return page ? `Unterseite: ${page.title.trim() || 'Ohne Titel'}` : 'Unterseite (gelöscht)';
}
