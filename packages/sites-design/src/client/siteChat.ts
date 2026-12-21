/**
 * The Chatbot on a public Website (`site/SiteChat.tsx`): posts a question (with the page's signed
 * `data-token`) to `data-endpoint` (`<Website>/chat` or `/bot/<slug>`) and shows the streamed answer with its sources. Same origin only, no storage, no history —
 * every question stands alone. Text goes into the page as text nodes, never as markup.
 */

interface ChatCitation {
  index: string;
  title: string;
  quote: string;
  url: string | null;
}

type Fetch = typeof fetch;

const CITE_MARKER = /\[cite:(\d+)\]/g;
const MESSAGES = {
  failed: 'Die Antwort kam nicht an. Bitte versuch es gleich noch einmal.',
  expired: 'Die Seite ist zu lange offen. Lade sie neu und stell deine Frage noch einmal.',
  busy: 'Antwort kommt …',
} as const;

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

/** `[cite:2]` becomes `[2]`: the numbers point into the source list under the answer. */
export function visibleAnswer(answer: string): string {
  return answer.replace(CITE_MARKER, '[$1]');
}

function renderSources(doc: Document, citations: readonly ChatCitation[]): HTMLElement | null {
  if (citations.length === 0) return null;
  const list = el(doc, 'ol');
  list.className = 'site:mt-2 site:flex site:flex-col site:gap-1 site:text-sm';
  for (const citation of citations) {
    const item = el(doc, 'li');
    const label = `[${citation.index}] ${citation.title}`;
    if (citation.url) {
      const link = el(doc, 'a', label);
      link.href = citation.url;
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      link.className = 'site:underline site:underline-offset-4';
      item.appendChild(link);
    } else {
      item.appendChild(el(doc, 'span', label));
    }
    if (citation.quote) item.appendChild(el(doc, 'q', citation.quote)).className = 'site:block';
    list.appendChild(item);
  }
  return list;
}

/** One `event:`/`data:` frame of the stream; anything else is ignored. */
export function parseFrame(frame: string): { event: string; data: unknown } | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (data.length === 0) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) as unknown };
  } catch {
    return null;
  }
}

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : null;

async function ask(chat: HTMLElement, question: string, fetchFn: Fetch): Promise<void> {
  const doc = chat.ownerDocument;
  const log = chat.querySelector('[data-chat-log]');
  const status = chat.querySelector('[data-chat-status]');
  const endpoint = chat.getAttribute('data-endpoint');
  if (!log || !endpoint) return;

  const asked = log.appendChild(el(doc, 'p', question));
  asked.setAttribute('data-chat-from', 'visitor');
  const answer = el(doc, 'div');
  answer.setAttribute('data-chat-from', 'bot');
  const text = answer.appendChild(el(doc, 'p'));
  log.appendChild(answer);
  // The panel scrolls; keep the new question in view so the answer streams in below it.
  asked.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  if (status) status.textContent = MESSAGES.busy;

  let shown = '';
  const show = (value: string) => {
    shown = value;
    text.textContent = visibleAnswer(value);
  };
  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ question, token: chat.getAttribute('data-token') ?? '' }),
      credentials: 'omit',
    });
    if (!res.ok || !res.body) {
      const error = field(await res.json().catch(() => null), 'error');
      // 403: the page token ran out (24 h); the server's text already says to reload.
      show(
        typeof error === 'string' ? error : res.status === 403 ? MESSAGES.expired : MESSAGES.failed
      );
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut = buffer.indexOf('\n\n');
      while (cut !== -1) {
        const parsed = parseFrame(buffer.slice(0, cut));
        buffer = buffer.slice(cut + 2);
        cut = buffer.indexOf('\n\n');
        if (!parsed) continue;
        if (parsed.event === 'text_delta') {
          const delta = field(parsed.data, 'text');
          if (typeof delta === 'string') show(shown + delta);
        } else if (parsed.event === 'completion') {
          const final = field(parsed.data, 'answer');
          if (typeof final === 'string' && final !== '') show(final);
          const citations = field(parsed.data, 'citations');
          const sources = renderSources(
            doc,
            Array.isArray(citations) ? (citations as ChatCitation[]) : []
          );
          if (sources) answer.appendChild(sources);
        } else if (parsed.event === 'error') {
          const error = field(parsed.data, 'error');
          show(typeof error === 'string' && error !== '' ? error : MESSAGES.failed);
        }
      }
    }
    if (shown === '') show(MESSAGES.failed);
  } catch {
    show(MESSAGES.failed);
  } finally {
    if (status) status.textContent = '';
  }
}

function wireChat(chat: HTMLElement, fetchFn: Fetch): void {
  const form = chat.querySelector<HTMLFormElement>('[data-chat-form]');
  const input = form?.querySelector<HTMLTextAreaElement>('textarea');
  const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!form || !input) return;
  let busy = false;
  const send = async (question: string) => {
    const trimmed = question.trim();
    if (busy || trimmed === '') return;
    busy = true;
    submit?.setAttribute('disabled', '');
    input.value = '';
    chat.querySelector('[data-chat-suggestions]')?.setAttribute('hidden', '');
    try {
      await ask(chat, trimmed, fetchFn);
    } finally {
      busy = false;
      submit?.removeAttribute('disabled');
      input.focus();
    }
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void send(input.value);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void send(input.value);
    }
  });
  for (const chip of chat.querySelectorAll<HTMLButtonElement>('[data-chat-suggestion]')) {
    chip.addEventListener('click', () => void send(chip.textContent ?? ''));
  }
}

function wireLauncher(launcher: HTMLElement): void {
  const open = launcher.querySelector<HTMLAnchorElement>('[data-chat-open]');
  const panel = launcher.querySelector<HTMLElement>('[data-chat-panel]');
  if (!open || !panel) return;
  open.setAttribute('role', 'button');
  open.setAttribute('aria-expanded', 'false');
  const setOpen = (next: boolean) => {
    panel.hidden = !next;
    open.setAttribute('aria-expanded', String(next));
    if (next) panel.querySelector<HTMLTextAreaElement>('textarea')?.focus();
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

export function initSiteChat(doc: Document, fetchFn: Fetch): void {
  const root = doc.documentElement;
  if (root.hasAttribute('data-site-chat-ready')) return;
  root.setAttribute('data-site-chat-ready', '');
  for (const chat of doc.querySelectorAll<HTMLElement>('[data-site-chat]')) wireChat(chat, fetchFn);
  for (const launcher of doc.querySelectorAll<HTMLElement>('[data-site-chat-launcher]')) {
    wireLauncher(launcher);
  }
}

initSiteChat(document, fetch.bind(globalThis));
