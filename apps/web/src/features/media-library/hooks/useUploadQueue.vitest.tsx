import { Announcer } from '@gruenerator/ui';
import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUploadQueue } from './useUploadQueue';

import type * as MediaLibrary from '@gruenerator/shared/media-library';
import type * as ReactQuery from '@tanstack/react-query';

let nextResult: { ok: boolean; error?: string } = { ok: true };

vi.mock('@gruenerator/shared/media-library', async (importOriginal) => ({
  ...(await importOriginal<typeof MediaLibrary>()),
  useMediaUpload: ({ onError }: { onError: (m: string) => void }) => ({
    progress: 0,
    upload: async () => {
      if (!nextResult.ok) onError(nextResult.error ?? 'kaputt');
      return nextResult.ok ? { id: 'x' } : null;
    },
  }),
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactQuery>()),
  useQueryClient: () => ({ invalidateQueries: () => Promise.resolve() }),
}));
vi.mock('@/utils/resumableMediaUpload', () => ({ resumableMediathekUpload: vi.fn() }));

const region = (p: 'polite' | 'assertive') => document.querySelector(`[data-announcer="${p}"]`);

async function runUpload(name: string) {
  const { result } = renderHook(() => useUploadQueue());
  await act(async () => {
    result.current.enqueue([new File(['x'], name)]);
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
}

describe('useUploadQueue announcements', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    nextResult = { ok: true };
    render(<Announcer />);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces a finished upload politely', async () => {
    await runUpload('foto.jpg');
    expect(region('polite')).toHaveTextContent('Hochgeladen: foto.jpg');
  });

  it('announces a failed upload assertively with the reason', async () => {
    nextResult = { ok: false, error: 'Datei zu groß' };
    await runUpload('film.mp4');
    expect(region('assertive')).toHaveTextContent('film.mp4: Datei zu groß');
  });
});
