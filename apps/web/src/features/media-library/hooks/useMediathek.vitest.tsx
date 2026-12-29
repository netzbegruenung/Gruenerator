import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@gruenerator/shared/media-library', () => ({
  MEDIATHEK_QUERY_KEY: ['content', 'mediathek'],
  mediathekQueryKey: () => ['content', 'mediathek', 'all'],
  fetchMediathekPage: async () => ({ items: [], total: 0, hasMore: false, offset: 0, limit: 50 }),
  renameMediathekItem: async () => true,
  deleteMediathekItem: vi.fn(),
  duplicateMediathekItem: vi.fn(),
  mediaApi: {},
}));
vi.mock('../../trash/invalidateAfterTrashChange', () => ({ invalidateAfterTrashChange: vi.fn() }));

import { useMediathek, type EditableEntry } from './useMediathek';

describe('useMediathek', () => {
  it('a renamed document reads the blog anew: its title is the article’s', async () => {
    const client = new QueryClient();
    client.setQueryData(['sites', 'blog', 's1', 'list'], []);
    const { result } = renderHook(() => useMediathek({ typ: 'all', search: '', sort: 'newest' }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    // Boundary: the rename reads kind and id only.
    const entry = { kind: 'office', id: 'd1' } as EditableEntry;
    await act(() => result.current.rename(entry, 'Neu'));
    expect(client.getQueryState(['sites', 'blog', 's1', 'list'])?.isInvalidated).toBe(true);
  });
});
