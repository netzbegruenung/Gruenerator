/**
 * The Chatbot's button on a public Website (`site/SiteChat.tsx`): opens and closes the panel and
 * loads the chat frame (`<Website>/chat?embed=1`) the first time the panel opens.
 */

/** The greeting bubble shows this long after the page loads. */
export const BUBBLE_DELAY_MS = 4000;
/** Closed once, the bubble stays away for the rest of the visit (this tab). */
const BUBBLE_DISMISSED_KEY = 'site-chat-bubble-dismissed';

function bubbleDismissed(): boolean {
  try {
    return sessionStorage.getItem(BUBBLE_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function dismissBubble(bubble: HTMLElement): void {
  bubble.hidden = true;
  try {
    sessionStorage.setItem(BUBBLE_DISMISSED_KEY, '1');
  } catch {
    // Without storage it comes back on the next page; nothing else breaks.
  }
}

/** Wires the launcher; returns how to open its panel (for the block „Chat“), or null. */
function wireLauncher(launcher: HTMLElement): (() => void) | null {
  const open = launcher.querySelector<HTMLAnchorElement>('[data-chat-open]');
  const panel = launcher.querySelector<HTMLElement>('[data-chat-panel]');
  const frame = panel?.querySelector<HTMLIFrameElement>('iframe[data-src]');
  if (!open || !panel || !frame) return null;
  open.setAttribute('role', 'button');
  open.setAttribute('aria-expanded', 'false');
  const bubble = launcher.querySelector<HTMLElement>('[data-chat-bubble]');
  const setOpen = (next: boolean) => {
    if (next && bubble) dismissBubble(bubble);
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
  if (bubble && !bubbleDismissed()) {
    launcher
      .querySelector('[data-chat-bubble-close]')
      ?.addEventListener('click', () => dismissBubble(bubble));
    setTimeout(() => {
      if (panel.hidden && !bubbleDismissed()) bubble.hidden = false;
    }, BUBBLE_DELAY_MS);
  }
  return () => setOpen(true);
}

export function initSiteChat(doc: Document): void {
  const root = doc.documentElement;
  if (root.hasAttribute('data-site-chat-ready')) return;
  root.setAttribute('data-site-chat-ready', '');
  let openPanel: (() => void) | null = null;
  for (const launcher of doc.querySelectorAll<HTMLElement>('[data-site-chat-launcher]')) {
    openPanel = wireLauncher(launcher) ?? openPanel;
  }
  // The block „Chat“ links to `<Website>/chat`; with the panel on the page it opens that instead.
  if (!openPanel) return;
  const show = openPanel;
  for (const trigger of doc.querySelectorAll<HTMLElement>('[data-chat-trigger]')) {
    trigger.addEventListener('click', (event) => {
      event.preventDefault();
      show();
    });
  }
}

initSiteChat(document);
