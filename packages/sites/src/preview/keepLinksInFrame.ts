/**
 * A srcdoc frame resolves every href against the app's URL, so a default navigation would load
 * the app (or a 404) inside the frame. In-page anchors scroll the frame instead; a link to another
 * page of the site hands over to `onPageLink`; every other link does nothing in the preview.
 * Inside a field edited in place, no link is followed; while editing, neither is an in-page link of
 * the header menu (a click there opens the menu's settings).
 */
export function keepLinksInFrame(
  doc: Document,
  event: Event,
  onPageLink?: (pageId: string) => void,
  editing = false
): void {
  const anchor = (event.target as Element | null)?.closest?.('a[href]');
  if (!anchor) return;
  event.preventDefault();
  // A click into a field edited in place (a link text, an e-mail, a phone number) places the
  // caret; following the link, even within the page, would jump away from it.
  if ((event.target as Element | null)?.closest?.('[data-inline-edit]')) return;
  // A link to another page of the site: the editor switches to it instead of navigating.
  const pageId = anchor.getAttribute('data-site-page');
  if (pageId) {
    onPageLink?.(pageId);
    return;
  }
  if (editing && anchor.closest('header nav')) return;
  const href = anchor.getAttribute('href') ?? '';
  if (!href.startsWith('#') || href.length < 2) return;
  // Turning a business card is `:target`, which scrolling does not set.
  if (anchor.hasAttribute('data-site-flip')) {
    doc.location.hash = href;
    return;
  }
  doc.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView({ block: 'start' });
}
