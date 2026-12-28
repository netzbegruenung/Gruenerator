type ShareNavigator = Pick<Navigator, 'share' | 'clipboard'>;

async function share(button: Element, nav: ShareNavigator): Promise<void> {
  const url = button.getAttribute('data-share-url') ?? '';
  const status = button.parentElement?.querySelector('[data-site-share-status]');
  if (status) status.textContent = '';
  if (nav.share) {
    try {
      await nav.share({ title: button.getAttribute('data-share-title') ?? '', url });
      return;
    } catch (error) {
      // The person closed the dialog. Anything else: copy the link instead.
      if ((error as { name?: unknown }).name === 'AbortError') return;
    }
  }
  let message = 'Link kopiert';
  try {
    await nav.clipboard.writeText(url);
  } catch {
    message = 'Link konnte nicht kopiert werden';
  }
  if (status) status.textContent = message;
}

/** The share button of a business card or link page; hidden until it can do something. */
export function initSiteShare(doc: Document, nav: ShareNavigator): void {
  const root = doc.documentElement;
  if (root.hasAttribute('data-site-share-ready')) return;
  root.setAttribute('data-site-share-ready', '');
  if (!nav.share && !nav.clipboard) return;

  for (const button of doc.querySelectorAll('[data-site-share]')) {
    button.removeAttribute('hidden');
    button.addEventListener('click', () => void share(button, nav));
  }
}

initSiteShare(document, navigator);
