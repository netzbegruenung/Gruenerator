import { Announcer } from '@gruenerator/ui';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EXPORT_STATUS, useSubtitlerExportStore } from './subtitlerExportStore';

const postExport = vi.hoisted(() => vi.fn());

vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getContractsClient: () => ({ subtitler: { postExport } }),
}));

const polite = () => document.querySelector('[data-announcer="polite"]');

function flush() {
  act(() => {
    vi.advanceTimersByTime(100);
  });
}

describe('subtitler export announcements', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    useSubtitlerExportStore.setState({ status: EXPORT_STATUS.IDLE });
    render(<Announcer />);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('says when the export starts', () => {
    postExport.mockReturnValue(new Promise(() => {}));
    act(() => {
      void useSubtitlerExportStore.getState().startExport([], { uploadId: 'u1' });
    });
    flush();
    expect(polite()).toHaveTextContent('Video wird exportiert …');
  });

  it('says when the video is ready', async () => {
    const triggerBlobDownload = vi.fn(async () => {});
    useSubtitlerExportStore.setState({ triggerBlobDownload });
    const response = new Response(new Uint8Array([1, 2, 3]));
    await act(async () => {
      await useSubtitlerExportStore
        .getState()
        .handleStreamingDownload(response, { uploadId: 'u1' });
    });
    flush();
    expect(triggerBlobDownload).toHaveBeenCalled();
    expect(polite()).toHaveTextContent('Dein Video ist fertig!');
  });
});
