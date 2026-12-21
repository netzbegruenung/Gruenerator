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

const SVG_NS = 'http://www.w3.org/2000/svg';
const MUTED = 'site:text-[color-mix(in_srgb,var(--site-color-ink)_72%,var(--site-color-ground))]';

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  text?: string,
  className?: string
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/** The small leaf in front of an answer; decorative. */
function leafAvatar(doc: Document): HTMLElement {
  const wrap = el(
    doc,
    'span',
    undefined,
    'site:flex site:h-8 site:w-8 site:shrink-0 site:items-center site:justify-center site:rounded-pill site:bg-[color-mix(in_srgb,var(--site-color-accent)_14%,var(--site-color-ground))] site:text-heading'
  );
  const svg = doc.createElementNS(SVG_NS, 'svg');
  for (const [name, value] of Object.entries({
    'aria-hidden': 'true',
    focusable: 'false',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: 'site:h-4 site:w-4',
  })) {
    svg.setAttribute(name, value);
  }
  for (const d of [
    'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z',
    'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12',
  ]) {
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  wrap.appendChild(svg);
  return wrap;
}

/** Three dots while the answer is on its way; the status line carries the words for screen readers. */
function typingDots(doc: Document): HTMLElement {
  const dots = el(
    doc,
    'span',
    undefined,
    'site:inline-flex site:items-center site:gap-1 site:py-2'
  );
  dots.setAttribute('data-chat-typing', '');
  dots.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i += 1) {
    const dot = el(doc, 'span', undefined, 'site:h-2 site:w-2 site:rounded-pill site:bg-current');
    dot.style.animationDelay = `${i * 0.16}s`;
    dots.appendChild(dot);
  }
  return dots;
}

/** `[cite:2]` becomes `[2]`: the numbers point into the source list under the answer. */
export function visibleAnswer(answer: string): string {
  return answer.replace(CITE_MARKER, '[$1]');
}

function renderSources(doc: Document, citations: readonly ChatCitation[]): HTMLElement | null {
  if (citations.length === 0) return null;
  const list = el(doc, 'ol', undefined, 'site:mt-3 site:flex site:flex-col site:gap-2');
  for (const citation of citations) {
    const item = el(
      doc,
      'li',
      undefined,
      'site:flex site:gap-3 site:rounded-[0.75rem] site:border site:border-[color-mix(in_srgb,var(--site-color-ink)_25%,var(--site-color-ground))] site:bg-ground site:p-3 site:text-small'
    );
    item.appendChild(
      el(
        doc,
        'span',
        citation.index,
        'site:flex site:h-6 site:w-6 site:shrink-0 site:items-center site:justify-center site:rounded-pill site:bg-[color-mix(in_srgb,var(--site-color-accent)_14%,var(--site-color-ground))] site:text-[0.8125rem] site:font-[700]'
      )
    );
    const body = item.appendChild(el(doc, 'div', undefined, 'site:min-w-0'));
    if (citation.url) {
      const link = el(
        doc,
        'a',
        citation.title,
        'site:font-[700] site:underline site:underline-offset-4'
      );
      link.href = citation.url;
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      body.appendChild(link);
    } else {
      body.appendChild(el(doc, 'span', citation.title, 'site:font-[700]'));
    }
    if (citation.quote) {
      body.appendChild(
        el(doc, 'q', citation.quote, `site:mt-1 site:block site:text-[0.8125rem] ${MUTED}`)
      );
    }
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
  const notice = chat.querySelector<HTMLElement>('[data-chat-notice]');
  const endpoint = chat.getAttribute('data-endpoint');
  if (!log || !endpoint) return;

  if (notice) {
    notice.hidden = true;
    notice.textContent = '';
  }
  const asked = log.appendChild(el(doc, 'div', undefined, 'site:flex site:justify-end'));
  asked.setAttribute('data-chat-from', 'visitor');
  asked.appendChild(
    el(
      doc,
      'p',
      question,
      'site:max-w-[80%] site:whitespace-pre-wrap site:break-words site:rounded-[1rem] site:rounded-ee-[0.25rem] site:bg-[color-mix(in_srgb,var(--site-color-accent)_16%,var(--site-color-ground))] site:px-4 site:py-2.5'
    )
  );
  const answer = el(doc, 'div', undefined, 'site:flex site:items-start site:gap-3');
  answer.setAttribute('data-chat-from', 'bot');
  answer.appendChild(leafAvatar(doc));
  const column = answer.appendChild(el(doc, 'div', undefined, 'site:min-w-0 site:flex-1'));
  const text = column.appendChild(
    el(doc, 'p', undefined, 'site:whitespace-pre-wrap site:break-words')
  );
  const dots = column.appendChild(typingDots(doc));
  log.appendChild(answer);
  // The log scrolls; keep the new question in view so the answer streams in below it.
  asked.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  if (status) status.textContent = MESSAGES.busy;

  let shown = '';
  const show = (value: string) => {
    shown = value;
    text.textContent = visibleAnswer(value);
    dots.remove();
  };
  /** Refusals and failures are a notice above the composer, not an answer. */
  const fail = (message: string) => {
    answer.remove();
    if (notice) {
      notice.textContent = message;
      notice.hidden = false;
    }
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
      fail(
        typeof error === 'string' ? error : res.status === 403 ? MESSAGES.expired : MESSAGES.failed
      );
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let failure: string | null = null;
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
          if (sources) column.appendChild(sources);
        } else if (parsed.event === 'error') {
          const error = field(parsed.data, 'error');
          failure = typeof error === 'string' && error !== '' ? error : MESSAGES.failed;
        }
      }
    }
    if (failure !== null && shown === '') fail(failure);
    else if (shown === '') fail(MESSAGES.failed);
  } catch {
    fail(MESSAGES.failed);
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
    input.style.height = '';
    chat.querySelector('[data-chat-welcome]')?.setAttribute('hidden', '');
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
  // Grows with the text; the stylesheet caps the height and the textarea scrolls from there.
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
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
