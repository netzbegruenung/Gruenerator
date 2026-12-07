import { Announcer } from '@gruenerator/ui';
import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../../test-utils';

const getAutoProgress = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ subtitler: { getAutoProgress } }),
}));
vi.mock('../../../utils/desktopNotification', () => ({ useDesktopNotify: () => vi.fn() }));

const { default: AutoProcessingScreen } = await import('./AutoProcessingScreen');

const region = (p: 'polite' | 'assertive') => document.querySelector(`[data-announcer="${p}"]`);

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
}

describe('AutoProcessingScreen announcements', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getAutoProgress.mockReset();
  });

  it('speaks the start, the stage change and the completion', async () => {
    getAutoProgress.mockResolvedValue({
      status: 200,
      body: { status: 'processing', stage: 4, overallProgress: 60 },
    });
    renderWithProviders(
      <>
        <Announcer />
        <AutoProcessingScreen uploadId="u1" onComplete={vi.fn()} />
      </>
    );
    await flush();
    await flush();
    expect(region('polite')).toHaveTextContent('Wird fertiggestellt...');

    getAutoProgress.mockResolvedValue({ status: 200, body: { status: 'complete' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    await flush();
    expect(region('polite')).toHaveTextContent('Fertig!');
  });

  it('speaks the error assertively', async () => {
    getAutoProgress.mockResolvedValue({
      status: 200,
      body: { status: 'error', error: 'Kaputt gegangen' },
    });
    renderWithProviders(
      <>
        <Announcer />
        <AutoProcessingScreen uploadId="u1" onComplete={vi.fn()} />
      </>
    );
    await flush();
    await flush();
    expect(region('assertive')).toHaveTextContent('Kaputt gegangen');
  });
});
