import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const pdfjs = vi.hoisted(() => ({
  opened: [] as { url: string; destroy: ReturnType<typeof vi.fn> }[],
}));

vi.mock('../notebook/citation-pdf/pdfDocument', () => ({
  loadPdfJs: async () => ({
    getDocument: ({ url }: { url: string }) => {
      const destroy = vi.fn(async () => undefined);
      pdfjs.opened.push({ url, destroy });
      return { promise: Promise.resolve({ url }), destroy };
    },
  }),
}));

import { usePdfSources } from './usePdfSources';

beforeEach(() => {
  pdfjs.opened.length = 0;
});

describe('usePdfSources', () => {
  it('keeps the documents of unchanged sources when a source is appended', async () => {
    const { result, rerender } = renderHook(({ ids }) => usePdfSources('d1', ids), {
      initialProps: { ids: ['s1'] },
    });
    await waitFor(() => expect(Object.keys(result.current)).toEqual(['s1']));
    const first = result.current['s1'];

    rerender({ ids: ['s1', 's2'] });
    await waitFor(() => expect(Object.keys(result.current).sort()).toEqual(['s1', 's2']));

    expect(result.current['s1']).toBe(first);
    expect(pdfjs.opened).toHaveLength(2);
    expect(pdfjs.opened[0]!.destroy).not.toHaveBeenCalled();
  });

  it('releases a document when its source is gone and everything on unmount', async () => {
    const { result, rerender, unmount } = renderHook(({ ids }) => usePdfSources('d1', ids), {
      initialProps: { ids: ['s1', 's2'] },
    });
    await waitFor(() => expect(Object.keys(result.current)).toHaveLength(2));

    rerender({ ids: ['s2'] });
    expect(pdfjs.opened[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(Object.keys(result.current)).toEqual(['s2']);

    unmount();
    expect(pdfjs.opened[1]!.destroy).toHaveBeenCalledTimes(1);
  });

  it('reads the public routes for a guest', async () => {
    renderHook(() => usePdfSources('d1', ['s1'], true));
    await waitFor(() => expect(pdfjs.opened).toHaveLength(1));
    expect(pdfjs.opened[0]!.url).toContain('/api/pdf-documents/public/d1/sources/s1');
  });
});
