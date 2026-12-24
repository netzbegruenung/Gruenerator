import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders, screen } from '../../../test-utils';
import { useMeetingStore } from '../stores/meetingStore';

import MeetingIndicator from './MeetingIndicator';

const invoke = vi.hoisted(() => vi.fn<(command: string) => Promise<unknown>>());
const native = vi.hoisted(() => ({ emit: {} as Record<string, () => void> }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (event: string, listener: () => void) => {
    native.emit[event] = listener;
    return Promise.resolve(() => {});
  },
}));

const IDLE = { phase: 'idle', id: null, seconds: 0, micLevel: 0, systemLevel: 0, error: null };
const RUNNING = { ...IDLE, phase: 'recording', id: 'm1', seconds: 65 };
const initialStore = useMeetingStore.getState();
let status: unknown = IDLE;

async function mount(route = '/chat') {
  const view = renderWithProviders(<MeetingIndicator />, { route });
  await act(async () => {});
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  useMeetingStore.setState(initialStore, true);
  status = IDLE;
  invoke.mockImplementation((command) =>
    command === 'meeting_status' ? Promise.resolve(status) : Promise.reject(new Error(command))
  );
});

describe('MeetingIndicator', () => {
  it('shows a recording that already runs and leads to it', async () => {
    status = RUNNING;
    const { container } = await mount();
    expect(screen.getByRole('link', { name: /Aufnahme läuft\s*1:05/ })).toHaveAttribute(
      'href',
      '/transkription'
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('follows the native side', async () => {
    const { container } = await mount();
    expect(container).toBeEmptyDOMElement();
    status = RUNNING;
    await act(async () => native.emit['meeting-changed']());
    expect(screen.getByRole('link')).toBeInTheDocument();
    status = { ...RUNNING, phase: 'paused' };
    await act(async () => native.emit['meeting-changed']());
    expect(screen.getByRole('link', { name: /Aufnahme pausiert/ })).toBeInTheDocument();
    status = IDLE;
    await act(async () => native.emit['meeting-changed']());
    expect(container).toBeEmptyDOMElement();
  });

  it('counts on', async () => {
    vi.useFakeTimers();
    try {
      status = RUNNING;
      await mount();
      status = { ...RUNNING, seconds: 66 };
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(screen.getByText('1:06')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the transcription page to the recorder', async () => {
    status = RUNNING;
    const { container } = await mount('/vertonen?modus=audio-zu-text');
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing in an app without recordings', async () => {
    invoke.mockImplementation(() => Promise.reject('command not found'));
    const { container } = await mount();
    expect(container).toBeEmptyDOMElement();
  });
});
