/**
 * The sidebar loads one page of threads at a time, not the whole account:
 * 2109 rows put ~19k DOM nodes on every page that shows the sidebar (#4379),
 * and a runtime holding thousands of threads made every keystroke in a composer
 * scan them all (#5987). The adapter pages by cursor; "Mehr anzeigen" calls the
 * runtime's loadMore.
 */
import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  useRemoteThreadListRuntime,
  type ChatModelAdapter,
  type RemoteThreadListAdapter,
} from '@assistant-ui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setMentionInstance } from '../lib/instanceState';
import { useRecentsFilterStore } from '../stores/recentsFilterStore';

import { ChatThreadList } from './ChatThreadList';

import type * as SharedApi from '@gruenerator/shared/api';

const listRecents = vi.fn();
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof SharedApi>()),
  getContractsClient: () => ({ content: { listRecents } }),
}));

const THREAD_PAGE_SIZE = 50;
const THREAD_COUNT = THREAD_PAGE_SIZE * 2 + 7;

const adapter: RemoteThreadListAdapter = {
  async list(params) {
    const start = params?.after ? Number(params.after) : 0;
    const end = Math.min(start + THREAD_PAGE_SIZE, THREAD_COUNT);
    return {
      threads: Array.from({ length: end - start }, (_, i) => ({
        remoteId: `t-${start + i}`,
        status: 'regular' as const,
        title: `Thread ${start + i}`,
      })),
      nextCursor: end < THREAD_COUNT ? String(end) : undefined,
    };
  },
  async fetch(id: string) {
    return { remoteId: id, status: 'regular' };
  },
  async initialize() {
    return { remoteId: 'minted-thread' };
  },
  async rename() {},
  async archive() {},
  async unarchive() {},
  async delete() {},
  async generateTitle() {
    throw new Error('unused');
  },
};

const modelAdapter: ChatModelAdapter = {
  async *run() {
    yield { content: [{ type: 'text', text: 'Antwort' }] };
  },
};

function useTestThreadRuntime() {
  return useLocalRuntime(modelAdapter);
}

function Harness() {
  const runtime = useRemoteThreadListRuntime({ runtimeHook: useTestThreadRuntime, adapter });
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  return (
    <QueryClientProvider client={client}>
      <AssistantRuntimeProvider runtime={runtime}>
        <ChatThreadList noScroll />
      </AssistantRuntimeProvider>
    </QueryClientProvider>
  );
}

const rowCount = () => screen.queryAllByText(/^Thread \d+$/).length;

const recents = (items: unknown[]) => ({
  status: 200,
  body: { items, nextCursor: null, notebooksMissing: false },
});

beforeEach(() => {
  localStorage.clear();
  useRecentsFilterStore.setState({ filter: 'all' });
  listRecents.mockReset().mockResolvedValue(recents([]));
});

describe('ChatThreadList paging', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders one page and grows by a page on "Mehr anzeigen"', async () => {
    render(<Harness />);

    await waitFor(() => expect(rowCount()).toBe(THREAD_PAGE_SIZE));
    expect(screen.getByText('Thread 0')).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mehr anzeigen' })));
    await waitFor(() => expect(rowCount()).toBe(THREAD_PAGE_SIZE * 2));

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mehr anzeigen' })));
    await waitFor(() => expect(rowCount()).toBe(THREAD_COUNT));
    expect(screen.queryByRole('button', { name: 'Mehr anzeigen' })).toBeNull();
  });

  it('keeps loading while the button stays in view', async () => {
    // A tall sidebar: the button is in view after every page.
    class AlwaysVisibleObserver {
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        queueMicrotask(() =>
          this.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver
          )
        );
      }
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', AlwaysVisibleObserver);

    render(<Harness />);

    await waitFor(() => expect(rowCount()).toBe(THREAD_COUNT));
    expect(screen.queryByRole('button', { name: 'Mehr anzeigen' })).toBeNull();
  });
});

describe('„Zuletzt"', () => {
  const doc = {
    kind: 'doc',
    id: 'd1',
    title: 'Haushaltsrede',
    date: '2026-12-28T10:00:00.000Z',
    href: '/office/d1',
    isOwner: true,
    subtype: 'docs',
  };

  it('narrows to one format and says so in the heading', async () => {
    listRecents.mockImplementation(({ query }: { query: { typ?: string } }) =>
      Promise.resolve(recents(query.typ === 'board' ? [] : [doc]))
    );
    render(<Harness />);
    await waitFor(() => expect(rowCount()).toBe(THREAD_PAGE_SIZE));

    act(() => useRecentsFilterStore.getState().setFilter('doc'));
    const row = await screen.findByRole('link', { name: 'Haushaltsrede' });
    expect(row.getAttribute('href')).toBe('/office/d1');
    expect(screen.getByRole('img', { name: 'Dokument' })).toBeTruthy();
    expect(rowCount()).toBe(0);
    expect(screen.getByRole('button', { name: 'Zuletzt · Dokumente' })).toBeTruthy();

    act(() => useRecentsFilterStore.getState().setFilter('board'));
    expect(await screen.findByText('Noch keine Boards')).toBeTruthy();
  });

  it('offers sharepics and videos only where the product has them', async () => {
    const labels = async () => {
      const { unmount } = render(<Harness />);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Filtern' }), { key: 'Enter' });
      const items = await screen.findAllByRole('menuitemradio');
      unmount();
      return items.map((item) => item.textContent);
    };
    expect(await labels()).toEqual(expect.arrayContaining(['Sharepics', 'Videos']));
    setMentionInstance('greendesk');
    try {
      expect(await labels()).toEqual(['Alles', 'Chats', 'Dokumente', 'Boards', 'Notebooks']);
    } finally {
      setMentionInstance('production');
    }
  });

  it('only folds on its heading and keeps the filter', async () => {
    listRecents.mockResolvedValue(recents([doc]));
    render(<Harness />);
    act(() => useRecentsFilterStore.getState().setFilter('doc'));
    await screen.findByRole('link', { name: 'Haushaltsrede' });

    fireEvent.click(screen.getByRole('button', { name: 'Zuletzt · Dokumente' }));
    const heading = screen.getByRole('button', { name: 'Zuletzt' });
    expect(heading.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Filtern' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Haushaltsrede' })).toBeNull();

    fireEvent.click(heading);
    expect(await screen.findByRole('link', { name: 'Haushaltsrede' })).toBeTruthy();
  });

  it('keeps the chats when the other formats fail to load', async () => {
    listRecents.mockResolvedValue({ status: 500, body: {} });
    render(<Harness />);
    await waitFor(() => expect(rowCount()).toBe(THREAD_PAGE_SIZE));
    expect(await screen.findByRole('button', { name: 'Erneut versuchen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mehr anzeigen' })).toBeTruthy();
  });
});
