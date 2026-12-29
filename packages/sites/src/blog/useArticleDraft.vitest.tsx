import { emptyArticleDoc, SITE_POST_CHANGED_CODE, type SitePost } from '@gruenerator/contracts';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type UpdateCall = { postId: string; body: Record<string, unknown> };
const mutateAsync = vi.fn<(call: UpdateCall) => Promise<SitePost>>();
const bodyOf = (index: number) => mutateAsync.mock.calls[index]![0].body;
vi.mock('./blogApi', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSitePostActions: () => ({ update: { mutateAsync } }),
}));

const { BlogApiError } = await import('./blogApi');
const { useArticleDraft } = await import('./useArticleDraft');

const post = (patch: Partial<SitePost> = {}): SitePost => ({
  id: 'p1',
  siteId: 's1',
  rev: 1,
  status: 'draft',
  slug: 'artikel',
  title: '',
  excerpt: '',
  body: emptyArticleDoc(),
  coverImage: '',
  coverImageFocus: null,
  authorName: '',
  metaDescription: '',
  categories: [],
  tags: [],
  publishedAt: null,
  createdAt: '2026-12-15T10:00:00.000Z',
  updatedAt: '2026-12-15T10:00:00.000Z',
  documentId: null,
  hasUnpublishedChanges: false,
  ...patch,
});

/** Answers each save like the server: rev + 1, the address from the title while untouched. */
function serverLike() {
  let rev = 1;
  mutateAsync.mockImplementation(async ({ body }: { body: Record<string, unknown> }) => {
    if (body['rev'] !== rev)
      throw new BlogApiError({ status: 409, body: { error: 'x', code: SITE_POST_CHANGED_CODE } });
    rev += 1;
    const slug = typeof body['slug'] === 'string' ? body['slug'] : 'aus-dem-titel';
    return post({ rev, slug, title: String(body['title'] ?? '') });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  mutateAsync.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('useArticleDraft', () => {
  it('saves once after typing stops, with the rev it read', async () => {
    serverLike();
    const { result } = renderHook(() => useArticleDraft('s1', post()));
    act(() => result.current.change({ title: 'A' }));
    act(() => result.current.change({ title: 'Ab' }));
    expect(result.current.state).toBe('unsaved');
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(bodyOf(0)).toMatchObject({ title: 'Ab', rev: 1 });
    expect(bodyOf(0)).not.toHaveProperty('slug');
    expect(result.current.state).toBe('saved');
    // The address the server gave from the title shows in the field.
    expect(result.current.fields.slug).toBe('aus-dem-titel');
  });

  it('sends what was typed during a save with the next rev', async () => {
    serverLike();
    let release: () => void = () => {};
    mutateAsync.mockImplementationOnce(
      ({ body }: { body: Record<string, unknown> }) =>
        new Promise((resolve) => {
          release = () => resolve(post({ rev: 2, title: String(body['title']) }));
        })
    );
    const { result } = renderHook(() => useArticleDraft('s1', post()));
    act(() => result.current.change({ title: 'Eins' }));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    act(() => result.current.change({ excerpt: 'Zwei' }));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    await act(async () => release());
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(mutateAsync).toHaveBeenCalledTimes(2);
    expect(bodyOf(1)).toMatchObject({ excerpt: 'Zwei', rev: 2 });
  });

  it('sends a changed address only once it is valid', async () => {
    serverLike();
    const { result } = renderHook(() => useArticleDraft('s1', post()));
    act(() => result.current.change({ slug: 'Halb fertig' }));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(bodyOf(0)).not.toHaveProperty('slug');
    act(() => result.current.change({ slug: 'mein-weg' }));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(bodyOf(1)).toMatchObject({ slug: 'mein-weg' });
  });

  it('settles to the rev of the last save, for publishing right after typing', async () => {
    serverLike();
    const { result } = renderHook(() => useArticleDraft('s1', post()));
    act(() => result.current.change({ title: 'Gerade getippt' }));
    let rev = 0;
    await act(async () => {
      rev = await result.current.settle();
    });
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(rev).toBe(2);
  });

  it('stops on a conflict instead of overwriting', async () => {
    mutateAsync.mockRejectedValue(
      new BlogApiError({ status: 409, body: { error: 'geändert', code: SITE_POST_CHANGED_CODE } })
    );
    const { result } = renderHook(() => useArticleDraft('s1', post()));
    act(() => result.current.change({ title: 'Meins' }));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(result.current.state).toBe('conflict');
    act(() => result.current.change({ title: 'Noch mehr' }));
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(mutateAsync).toHaveBeenCalledTimes(1);
  });
});
