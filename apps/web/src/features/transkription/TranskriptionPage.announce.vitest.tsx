import { Announcer } from '@gruenerator/ui';
import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test-utils';

vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));
vi.mock('./components/TranscriptionResult', () => ({ default: () => null }));
vi.mock('./components/AudioVisualizer', () => ({ default: () => null }));
vi.mock('./components/UploadZone', () => ({ default: () => null }));

const transcription = vi.hoisted(() => ({
  state: { status: 'idle', error: null } as Record<string, unknown>,
}));
const protokoll = vi.hoisted(() => ({
  state: { status: 'idle', result: '', typ: null, error: null } as Record<string, unknown>,
}));

vi.mock('./hooks/useTranscription', () => ({
  useTranscription: () => ({
    state: transcription.state,
    transcribe: vi.fn(),
    reset: vi.fn(),
    restore: vi.fn(),
  }),
}));
vi.mock('./hooks/useProtokoll', () => ({
  useProtokoll: () => ({
    state: protokoll.state,
    formatAsProtokoll: vi.fn(),
    reset: vi.fn(),
    restore: vi.fn(),
  }),
}));

const { default: TranskriptionPage } = await import('./TranskriptionPage');

const region = (p: 'polite' | 'assertive') => document.querySelector(`[data-announcer="${p}"]`);

function flush() {
  act(() => {
    vi.advanceTimersByTime(100);
  });
}

function mount() {
  return renderWithProviders(
    <>
      <Announcer />
      <TranskriptionPage />
    </>
  );
}

describe('TranskriptionPage announcements', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    transcription.state = { status: 'idle', error: null };
    protokoll.state = { status: 'idle', result: '', typ: null, error: null };
  });

  it('stays silent on a restored result and speaks the error of the transcription', () => {
    const view = mount();
    transcription.state = {
      status: 'done',
      text: 'x',
      segments: [],
      hasTimestamps: false,
      error: null,
    };
    view.rerender(
      <>
        <Announcer />
        <TranskriptionPage />
      </>
    );
    flush();
    // A saved transcript loaded on mount also lands as 'done' — not news.
    expect(region('polite')).toBeEmptyDOMElement();

    transcription.state = { status: 'error', error: 'Transkription fehlgeschlagen' };
    view.rerender(
      <>
        <Announcer />
        <TranskriptionPage />
      </>
    );
    flush();
    expect(region('assertive')).toHaveTextContent('Transkription fehlgeschlagen');
  });

  it('speaks the Protokoll run and its error', () => {
    transcription.state = {
      status: 'done',
      text: 'x',
      segments: [],
      hasTimestamps: false,
      error: null,
    };
    const view = mount();
    protokoll.state = { status: 'generating', result: '', typ: null, error: null };
    view.rerender(
      <>
        <Announcer />
        <TranskriptionPage />
      </>
    );
    flush();
    expect(region('polite')).toHaveTextContent('Protokoll wird erstellt...');

    protokoll.state = { status: 'error', result: '', typ: null, error: 'Protokoll kaputt' };
    view.rerender(
      <>
        <Announcer />
        <TranskriptionPage />
      </>
    );
    flush();
    expect(region('assertive')).toHaveTextContent('Protokoll kaputt');
  });
});
