/**
 * The Chatbot's button on a public Website (`site/SiteChat.tsx`): opens and closes the panel and
 * loads the chat frame (`<Website>/chat?embed=1`) the first time the panel opens.
 */

function wireLauncher(launcher: HTMLElement): void {
  const open = launcher.querySelector<HTMLAnchorElement>('[data-chat-open]');
  const panel = launcher.querySelector<HTMLElement>('[data-chat-panel]');
  const frame = panel?.querySelector<HTMLIFrameElement>('iframe[data-src]');
  if (!open || !panel || !frame) return;
  open.setAttribute('role', 'button');
  open.setAttribute('aria-expanded', 'false');
  const setOpen = (next: boolean) => {
    if (next && !frame.getAttribute('src')) frame.src = frame.dataset.src ?? '';
    panel.hidden = !next;
    open.setAttribute('aria-expanded', String(next));
    if (next) frame.focus();
    else open.focus();
  };
  open.addEventListener('click', (event) => {
    event.preventDefault();
    setOpen(panel.hasAttribute('hidden'));
  });
  launcher.querySelector('[data-chat-close]')?.addEventListener('click', () => setOpen(false));
  launcher.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hasAttribute('hidden')) {
      event.preventDefault();
      setOpen(false);
    }
  });
}

export function initSiteChat(doc: Document): void {
  const root = doc.documentElement;
  if (root.hasAttribute('data-site-chat-ready')) return;
  root.setAttribute('data-site-chat-ready', '');
  for (const launcher of doc.querySelectorAll<HTMLElement>('[data-site-chat-launcher]')) {
    wireLauncher(launcher);
  }
}

initSiteChat(document);
