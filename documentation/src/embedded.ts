import ExecutionEnvironment from '@docusaurus/ExecutionEnvironment';

/**
 * The Grünerator desktop app shows an article in a tab of its own, as an iframe
 * (`apps/web/src/features/desktop/pages/DokuPage.tsx`). From outside it can neither read the
 * article's title nor open a link that leads away from the docs, so the page tells it.
 */
const embedded = ExecutionEnvironment.canUseDOM && window.parent !== window;

/** Public content only (a title, a link's address), so any parent may read it. */
const tell = (
  message: { type: 'doku:title'; title: string } | { type: 'doku:open'; url: string }
) => window.parent.postMessage(message, '*');

if (embedded) {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || !/^https?:$/.test(link.protocol)) return;
    if (link.origin === window.location.origin && link.target !== '_blank') return;
    event.preventDefault();
    tell({ type: 'doku:open', url: link.href });
  });
}

export function onRouteDidUpdate(): void {
  if (!embedded) return;
  // The new page's heading is in the document one tick later.
  setTimeout(() => {
    const title = document.querySelector('h1')?.textContent?.trim();
    if (title) tell({ type: 'doku:title', title });
  });
}
