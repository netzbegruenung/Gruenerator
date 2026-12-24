import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders, screen } from '../../test-utils';

import { useLastTranscriptionStore } from './stores/lastTranscriptionStore';

import type * as ApiClient from '../../components/utils/apiClient';
import type * as Platform from '../../utils/platform';

const TEXT = '[speaker_0] Hallo zusammen.';
const post = vi.hoisted(() => vi.fn());
const transcription = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  pending: Promise.resolve(),
}));

vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));
vi.mock('../../utils/platform', async (original) => ({
  ...(await original<typeof Platform>()),
  isDesktopApp: () => true,
}));
vi.mock('../../components/utils/apiClient', async (original) => ({
  ...(await original<typeof ApiClient>()),
  default: { post },
}));
vi.mock('./components/TranscriptionResult', () => ({ default: () => null }));
vi.mock('./components/AudioVisualizer', () => ({ default: () => null }));
vi.mock('./components/UploadZone', () => ({ default: () => null }));
vi.mock('./components/MeetingRecorder', () => ({
  default: ({ onRecording }: { onRecording: (file: File, notes: string) => Promise<unknown> }) => (
    <button type="button" onClick={() => void onRecording(new File(['x'], 'm.m4a'), 'Radweg')}>
      Aufnahme fertig
    </button>
  ),
}));
vi.mock('./hooks/useTranscription', () => ({
  useTranscription: () => ({
    state: transcription.state,
    transcribe: async () => {
      await transcription.pending;
      transcription.state = DONE;
      return { text: TEXT, segments: [], hasTimestamps: false, speakerMap: { speaker_0: 'Ada' } };
    },
    reset: () => {
      transcription.state = { status: 'idle', error: null };
    },
    restore: () => {
      transcription.state = DONE;
    },
  }),
}));

const DONE = {
  status: 'done',
  text: TEXT,
  segments: [],
  hasTimestamps: false,
  speakerMap: {},
  error: null,
};

const { default: TranskriptionPage } = await import('./TranskriptionPage');

async function writeProtokoll(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /Protokoll/ }));
  await user.click(await screen.findByRole('menuitem', { name: /Ergebnisprotokoll/ }));
}

describe('a recorded meeting', () => {
  beforeEach(() => {
    localStorage.clear();
    useLastTranscriptionStore.setState({ last: null });
    transcription.state = { status: 'idle', error: null };
    post.mockReset().mockResolvedValue({ data: { content: '# Protokoll' } });
  });

  it('is saved when the page was left during the transcription', async () => {
    let finish = () => {};
    transcription.pending = new Promise((resolve) => {
      finish = resolve;
    });
    const user = userEvent.setup();
    const view = renderWithProviders(<TranskriptionPage />);
    await user.click(await screen.findByRole('button', { name: 'Aufnahme fertig' }));
    view.unmount();
    await act(async () => finish());
    expect(useLastTranscriptionStore.getState().last).toMatchObject({
      text: TEXT,
      speakerMap: { speaker_0: 'Ada' },
      fileName: 'm.m4a',
      notes: 'Radweg',
    });
  });

  it('brings its notes into the protocol, also after a reload', async () => {
    const user = userEvent.setup();
    const view = renderWithProviders(<TranskriptionPage />);
    await user.click(await screen.findByRole('button', { name: 'Aufnahme fertig' }));
    await writeProtokoll(user);
    const body = { inputText: TEXT, protokollTyp: 'Ergebnisprotokoll', notes: 'Radweg' };
    expect(post).toHaveBeenLastCalledWith('/voice/protokoll', body, expect.anything());

    view.unmount();
    transcription.state = { status: 'idle', error: null };
    useLastTranscriptionStore.getState().patch({ protokoll: '', protokollTyp: null });
    post.mockClear();
    renderWithProviders(<TranskriptionPage />);
    await user.click(await screen.findByRole('button', { name: 'Wiederherstellen' }));
    await writeProtokoll(user);
    expect(post).toHaveBeenLastCalledWith('/voice/protokoll', body, expect.anything());
  });
});
