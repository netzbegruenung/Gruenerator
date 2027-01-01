/**
 * The "Mehr Optionen" menu of a thread row mounts only on first use.
 *
 * Every mounted Radix menu root registers a capture-phase `keydown` listener on
 * `document` (and re-adds pointer listeners on each keystroke). With one menu
 * per thread, users with thousands of threads paid ~20 ms per keypress anywhere
 * in the app. The rows now render a plain button until the menu is opened.
 */
import { ThreadListPrimitive } from '@assistant-ui/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GrueneratorChatRuntimeProvider } from '../../runtime/GrueneratorChatRuntime';
import { requestThreadListReload } from '../../runtime/GrueneratorThreadListAdapter';
import { useChatConfigStore } from '../../stores/chatConfigStore';

import { GrueneratorThreadListItem } from './ThreadListItem';

vi.mock('../../hooks/useChatCollaboration', () => ({
  useChatCollaboration: () => ({
    provider: null,
    typingUsers: [],
    setTyping: () => {},
    broadcastNewMessage: () => {},
  }),
}));

function makeThreads(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    title: `Unterhaltung ${i + 1}`,
    slugSuffix: `slug${i}`,
    agentId: 'gruenerator-universal',
    threadType: 'chat',
    status: 'regular',
    lastMessage: 'x',
    accessType: 'owner',
    updatedAt: new Date(Date.now() - (i + 1) * 3_600_000).toISOString(),
  }));
}

const fetchCalls: Array<{ url: string; method: string; body: unknown }> = [];
/** What `list()` returns; tests mutate it to simulate a server-side change. */
let threads: ReturnType<typeof makeThreads> = [];

function configureFetch(count: number) {
  threads = makeThreads(count);
  fetchCalls.length = 0;
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  useChatConfigStore.getState().configure({
    fetch: async (url: string, init?: RequestInit) => {
      fetchCalls.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      });
      if (url.split('?')[0] === '/api/chat-service/threads') return json(threads);
      return json({});
    },
    onUnauthorized: () => {},
  });
}

function Sidebar() {
  return (
    <GrueneratorChatRuntimeProvider userId="u1" activePath="/chat" onNavigate={() => {}}>
      <nav data-testid="sidebar">
        <ThreadListPrimitive.Root>
          <ThreadListPrimitive.Items components={{ ThreadListItem: GrueneratorThreadListItem }} />
        </ThreadListPrimitive.Root>
      </nav>
    </GrueneratorChatRuntimeProvider>
  );
}

/** Renders `count` rows and counts capture-phase keydown listeners added to document. */
async function countCaptureKeydownListeners(count: number) {
  configureFetch(count);
  const spy = vi.spyOn(document, 'addEventListener');
  render(<Sidebar />);
  const sidebar = await screen.findByTestId('sidebar');
  await within(sidebar).findByText(`Unterhaltung ${count}`);
  expect(within(sidebar).getAllByLabelText('Mehr Optionen')).toHaveLength(count);
  const added = spy.mock.calls.filter(([type, , options]) => {
    const capture = typeof options === 'boolean' ? options : options?.capture;
    return type === 'keydown' && capture === true;
  }).length;
  spy.mockRestore();
  cleanup();
  return added;
}

async function renderRows(count: number) {
  configureFetch(count);
  const user = userEvent.setup();
  render(<Sidebar />);
  const sidebar = await screen.findByTestId('sidebar');
  const title = await within(sidebar).findByText('Unterhaltung 1');
  const row = title.closest('a')!.parentElement!;
  return { user, trigger: within(row).getByLabelText('Mehr Optionen') };
}

describe('LazyMoreMenu — Thread-Zeilen-Menü wird erst bei Bedarf gemountet', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registriert keine keydown-Capture-Listener pro Zeile', async () => {
    // Compared against a single row instead of asserting zero: the runtime
    // provider or other primitives may add their own document listeners, but
    // none of them may scale with the number of rows.
    const withOne = await countCaptureKeydownListeners(1);
    const withMany = await countCaptureKeydownListeners(8);
    expect(withMany).toBe(withOne);
  });

  it('öffnet das Menü per Klick mit seinen Einträgen', async () => {
    const { user, trigger } = await renderRows(3);
    expect(screen.queryByRole('menu')).toBeNull();

    await user.click(trigger);

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Anheften')).toBeInTheDocument();
    expect(within(menu).getByText('Löschen')).toBeInTheDocument();
  });

  it('öffnet das Menü per Enter auf dem fokussierten Button', async () => {
    const { user, trigger } = await renderRows(3);
    trigger.focus();
    expect(trigger).toHaveFocus();

    await user.keyboard('{Enter}');

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Anheften')).toBeInTheDocument();
    expect(within(menu).getByText('Löschen')).toBeInTheDocument();
  });

  it('öffnet bei Touch erst auf Tippen, nicht schon beim Aufsetzen (Scrollen)', async () => {
    const { trigger } = await renderRows(3);

    fireEvent.pointerDown(trigger, { pointerType: 'touch', button: 0 });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(trigger);
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });
});

describe('Thread-Zeilen-Menü — Einträge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // A Radix dialog closed by the previous test can leave `pointer-events:
    // none` on body until its layer unmounts asynchronously.
    document.body.style.removeProperty('pointer-events');
  });

  it('führt Archivieren und Löschen als Menüeinträge (Pfeiltasten erreichen sie)', async () => {
    const { user, trigger } = await renderRows(3);
    await user.click(trigger);

    const menu = await screen.findByRole('menu');
    const items = within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent?.trim());
    expect(items).toEqual(expect.arrayContaining(['Umbenennen', 'Archivieren', 'Löschen']));
  });

  it('benennt die Unterhaltung über den Dialog um', async () => {
    const { user, trigger } = await renderRows(3);
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Umbenennen' }));

    const dialog = await screen.findByRole('dialog', { name: 'Unterhaltung umbenennen' });
    const input = within(dialog).getByLabelText('Name der Unterhaltung');
    expect(input).toHaveValue('Unterhaltung 1');

    await user.clear(input);
    await user.type(input, 'Tempo 30{Enter}');

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const patch = fetchCalls.find(
      (c) => c.method === 'PATCH' && c.url === '/api/chat-service/threads'
    );
    expect(patch?.body).toEqual({ threadId: makeThreads(1)[0]!.id, title: 'Tempo 30' });
    expect(await screen.findByText('Tempo 30')).toBeInTheDocument();
  });

  it('lässt eine laufende Eingabe stehen, wenn währenddessen ein neuer Titel ankommt', async () => {
    const { user, trigger } = await renderRows(3);
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Umbenennen' }));

    const dialog = await screen.findByRole('dialog', { name: 'Unterhaltung umbenennen' });
    const input = within(dialog).getByLabelText('Name der Unterhaltung');
    await user.clear(input);
    await user.type(input, 'Mein Titel');

    // The server's generated title lands while the dialog is open.
    threads[0]!.title = 'Generierter Titel';
    requestThreadListReload();
    expect(await screen.findByText('Generierter Titel')).toBeInTheDocument();

    expect(input).toHaveValue('Mein Titel');
  });
});

describe('Temporärer Chat in der Seitenleiste', () => {
  it('zeichnet keine Zeile für einen temporären Thread', async () => {
    configureFetch(2);
    // The server never lists one; the single-thread lookup (reload, deep link)
    // does return it, flagged — and the runtime keeps the open one as an item.
    threads[0] = Object.assign(threads[0], { title: 'Temporärer Chat', temporary: true });
    render(<Sidebar />);
    const sidebar = await screen.findByTestId('sidebar');
    await within(sidebar).findByText('Unterhaltung 2');
    expect(within(sidebar).queryByText('Temporärer Chat')).toBeNull();
    cleanup();
  });
});
