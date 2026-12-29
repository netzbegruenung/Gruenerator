// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { isDocumentOwner, useArticleFlush, useOpenBlogPanel } from './blogArticle';

const provider = { hasUnsyncedChanges: false, on: vi.fn(), off: vi.fn() };

describe('isDocumentOwner', () => {
  it('knows the creator and an owner permission, nobody else', () => {
    expect(isDocumentOwner({ created_by: 'u1' }, 'u1')).toBe(true);
    expect(
      isDocumentOwner({ created_by: 'u2', permissions: { u1: { level: 'owner' } } }, 'u1')
    ).toBe(true);
    expect(
      isDocumentOwner({ created_by: 'u2', permissions: { u1: { level: 'editor' } } }, 'u1')
    ).toBe(false);
    expect(isDocumentOwner(null, 'u1')).toBe(false);
    expect(isDocumentOwner({ created_by: 'u1' }, null)).toBe(false);
  });
});

describe('useOpenBlogPanel', () => {
  it('opens once per document, as soon as the article is known', () => {
    const open = vi.fn();
    const { rerender } = renderHook(
      (props: { id: string; bereich: string | null; hasArticle: boolean }) =>
        useOpenBlogPanel(props.id, props.bereich, props.hasArticle, open),
      { initialProps: { id: 'd1', bereich: 'blog', hasArticle: false } }
    );
    expect(open).not.toHaveBeenCalled();
    rerender({ id: 'd1', bereich: 'blog', hasArticle: true });
    rerender({ id: 'd1', bereich: 'blog', hasArticle: false });
    rerender({ id: 'd1', bereich: 'blog', hasArticle: true });
    expect(open).toHaveBeenCalledTimes(1);
    rerender({ id: 'd2', bereich: 'blog', hasArticle: true });
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('opens nothing on a narrow window, and not later when it gets wider', () => {
    const open = vi.fn();
    const { rerender } = renderHook(
      (props: { narrow: boolean }) => useOpenBlogPanel('d1', 'blog', true, open, props.narrow),
      { initialProps: { narrow: true } }
    );
    rerender({ narrow: false });
    expect(open).not.toHaveBeenCalled();
  });

  it('opens nothing without the parameter', () => {
    const open = vi.fn();
    renderHook(() => useOpenBlogPanel('d1', null, true, open));
    expect(open).not.toHaveBeenCalled();
  });
});

describe('useArticleFlush', () => {
  const flush = () => renderHook(() => useArticleFlush()).result.current;

  it('answers ok, or offline without a connection', async () => {
    await expect(flush().flush(provider, true)).resolves.toBe('ok');
    await expect(flush().flush(provider, false)).resolves.toBe('offline');
  });

  it('waits for the rename and reports its failure once', async () => {
    const chain = flush();
    let answer: (renamed: boolean) => void = () => {};
    chain.trackRename(new Promise((resolve) => (answer = resolve)));
    const first = chain.flush(provider, true);
    answer(false);
    await expect(first).resolves.toBe('rename-failed');
    await expect(chain.flush(provider, true)).resolves.toBe('ok');
  });
});
