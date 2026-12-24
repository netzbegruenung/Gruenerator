import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import { axe, renderWithProviders } from '../../../test-utils';
import { useMeetingNotesStore } from '../../desktop/stores/meetingNotesStore';
import { useMeetingStore } from '../../desktop/stores/meetingStore';

import MeetingRecorder, { type MeetingResult } from './MeetingRecorder';

const invoke = vi.hoisted(() =>
  vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>()
);
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));

const IDLE = {
  phase: 'idle',
  id: null,
  seconds: 0,
  micLevel: 0,
  systemLevel: 0,
  error: null as string | null,
};
const RUNNING = {
  ...IDLE,
  phase: 'recording',
  id: 'm1',
  seconds: 65,
  micLevel: 0.4,
  systemLevel: 0.3,
};
const NOTES_KEY = 'gruenerator-meeting-notes';
const MEETING = { id: 'm1', startedAt: 1_800_000_000, seconds: 65 };

/** Plays the native side. */
let native: { status: Record<string, unknown>; files: (typeof MEETING)[]; supported: boolean };

const calls = (command: string) => invoke.mock.calls.filter(([name]) => name === command);
const onRecording = vi.fn<(file: File, notes: string) => Promise<MeetingResult>>();
const initialStore = useMeetingStore.getState();

function signIn(isAdmin: boolean) {
  useAuthStore.setState({ user: { id: 'u1', is_admin: isAdmin } as never });
}

async function mount(isReady = true) {
  const view = renderWithProviders(<MeetingRecorder isReady={isReady} onRecording={onRecording} />);
  await act(async () => {});
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  useMeetingStore.setState(initialStore, true);
  useMeetingNotesStore.setState({ notes: {} });
  signIn(true);
  native = { status: IDLE, files: [], supported: true };
  onRecording.mockResolvedValue('done');
  invoke.mockImplementation((command, args) => {
    switch (command) {
      case 'meeting_support':
        return native.supported ? Promise.resolve(true) : Promise.reject('command not found');
      case 'meeting_status':
        return Promise.resolve(native.status);
      case 'meeting_start':
        native.status = RUNNING;
        return Promise.resolve('m1');
      case 'meeting_stop':
        native.status = IDLE;
        native.files = [MEETING];
        return Promise.resolve('m1');
      case 'meeting_pause':
        native.status = { ...RUNNING, phase: args?.paused ? 'paused' : 'recording' };
        return Promise.resolve();
      case 'meeting_unfinished':
        return Promise.resolve(native.files);
      case 'meeting_read':
        return Promise.resolve(new ArrayBuffer(8));
      case 'meeting_discard':
        native.files = native.files.filter((file) => file.id !== args?.id);
        return Promise.resolve();
      default:
        return Promise.reject(new Error(command));
    }
  });
});

describe('MeetingRecorder', () => {
  it('stays hidden without native support', async () => {
    native.supported = false;
    await mount();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('stays hidden for people who are not instance admins', async () => {
    signIn(false);
    await mount();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('still lets them stop a recording that runs', async () => {
    signIn(false);
    native.status = RUNNING;
    await mount();
    expect(screen.getByRole('button', { name: 'Stoppen' })).toBeEnabled();
  });

  it('needs consent before every start', async () => {
    const user = userEvent.setup();
    await mount();
    const start = () => screen.getByRole('button', { name: 'Meeting aufnehmen' });
    expect(start()).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /einverstanden/ }));
    await user.click(start());
    expect(calls('meeting_start')).toHaveLength(1);
    await user.click(await screen.findByRole('button', { name: 'Stoppen' }));
    await waitFor(() => expect(start()).toBeDisabled());
    expect(screen.getByRole('checkbox', { name: /einverstanden/ })).not.toBeChecked();
  });

  it('shows a running recording after a reload', async () => {
    native.status = RUNNING;
    await mount();
    expect(screen.getByText('1:05')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Stoppen' })).toBeEnabled();
  });

  it('pauses and continues', async () => {
    const user = userEvent.setup();
    native.status = RUNNING;
    await mount();
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await user.click(await screen.findByRole('button', { name: 'Fortsetzen' }));
    expect(calls('meeting_pause').map(([, args]) => args)).toEqual([
      { paused: true },
      { paused: false },
    ]);
  });

  it('hints at silent system audio', async () => {
    vi.useFakeTimers();
    try {
      native.status = { ...RUNNING, seconds: 0, systemLevel: 0 };
      await mount();
      const tick = async (seconds: number, systemLevel = 0) => {
        native.status = { ...RUNNING, seconds, systemLevel };
        await act(() => vi.advanceTimersByTimeAsync(500));
      };
      await tick(19);
      expect(screen.queryByText(/kein Ton an/)).not.toBeInTheDocument();
      await tick(20);
      expect(screen.getByText(/Systemeinstellungen/)).toBeInTheDocument();
      await tick(21, 0.2);
      expect(screen.queryByText(/kein Ton an/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('deletes the recording only after a transcript', async () => {
    const user = userEvent.setup();
    native.status = RUNNING;
    onRecording.mockResolvedValueOnce('failed');
    await mount();
    await user.click(screen.getByRole('button', { name: 'Stoppen' }));

    const retry = await screen.findByRole('button', { name: 'Erneut versuchen' });
    const [file] = onRecording.mock.calls[0];
    expect(file.name).toMatch(/^Meeting \d{4}-\d\d-\d\d \d\d\.\d\d\.m4a$/);
    expect([file.type, file.size]).toEqual(['audio/x-m4a', 8]);
    expect(calls('meeting_read')).toEqual([['meeting_read', { id: 'm1' }]]);
    expect(calls('meeting_discard')).toHaveLength(0);

    await user.click(retry);
    await waitFor(() => expect(calls('meeting_discard')).toHaveLength(1));
    expect(onRecording).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Noch nicht ausgewertet')).not.toBeInTheDocument();
  });

  it('keeps the notes over a reload and until the recording is evaluated', async () => {
    const user = userEvent.setup();
    native.status = RUNNING;
    onRecording.mockResolvedValueOnce('failed');
    const view = await mount();
    await user.type(screen.getByRole('textbox', { name: /Stichworte/ }), 'Radweg');
    view.unmount();
    // What a reload does: the memory is gone, the storage is read again.
    const saved = localStorage.getItem(NOTES_KEY)!;
    useMeetingNotesStore.setState({ notes: {} });
    localStorage.setItem(NOTES_KEY, saved);
    await useMeetingNotesStore.persist.rehydrate();
    await mount();
    expect(screen.getByRole('textbox', { name: /Stichworte/ })).toHaveValue('Radweg');

    await user.click(screen.getByRole('button', { name: 'Stoppen' }));
    await user.click(await screen.findByRole('button', { name: 'Erneut versuchen' }));
    await waitFor(() => expect(calls('meeting_discard')).toHaveLength(1));
    expect(onRecording.mock.calls.map(([, notes]) => notes)).toEqual(['Radweg', 'Radweg']);
    expect(localStorage.getItem(NOTES_KEY)).not.toContain('Radweg');
  });

  it('deletes the notes with the recording, and old ones on their own', async () => {
    const user = userEvent.setup();
    const { write } = useMeetingNotesStore.getState();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 8 * 24 * 60 * 60 * 1000 });
    write('old', 'Vergessen');
    vi.useRealTimers();
    write('m1', 'Radweg');
    expect(Object.keys(useMeetingNotesStore.getState().notes)).toEqual(['m1']);

    native.files = [MEETING];
    await mount();
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(useMeetingNotesStore.getState().notes).toEqual({}));
  });

  it('does not evaluate a recording twice when the page was left meanwhile', async () => {
    const user = userEvent.setup();
    native.files = [MEETING];
    let finish: (result: MeetingResult) => void = () => {};
    onRecording.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const view = await mount();
    await user.click(screen.getByRole('button', { name: 'Auswerten' }));
    view.unmount();
    await mount();
    expect(screen.getByRole('button', { name: 'Wird ausgewertet …' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Löschen' })).toBeDisabled();

    await act(async () => finish('done'));
    await waitFor(() =>
      expect(screen.queryByText('Noch nicht ausgewertet')).not.toBeInTheDocument()
    );
    expect(onRecording).toHaveBeenCalledTimes(1);
  });

  it('says so when the microphone is gone', async () => {
    native.status = { ...RUNNING, interrupted: true };
    await mount();
    expect(screen.getByText('Aufnahme unterbrochen')).toBeInTheDocument();
    expect(screen.getByText(/Mikrofon liefert keinen Ton/)).toBeInTheDocument();
  });

  it('keeps a recording without speech', async () => {
    const user = userEvent.setup();
    native.files = [MEETING];
    onRecording.mockResolvedValue('empty');
    await mount();
    await user.click(screen.getByRole('button', { name: 'Auswerten' }));
    expect(
      await screen.findByText('In der Aufnahme wurde keine Sprache erkannt.')
    ).toBeInTheDocument();
    expect(calls('meeting_discard')).toHaveLength(0);
  });

  it('offers an unfinished recording', async () => {
    const user = userEvent.setup();
    native.files = [MEETING];
    await mount();
    expect(onRecording).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Auswerten' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(calls('meeting_discard')).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() =>
      expect(calls('meeting_discard')).toEqual([['meeting_discard', { id: 'm1' }]])
    );
  });

  it('does not transcribe a recording under two seconds', async () => {
    const user = userEvent.setup();
    native.files = [{ ...MEETING, seconds: 1 }];
    await mount();
    await user.click(screen.getByRole('button', { name: 'Auswerten' }));
    expect(await screen.findByText('Die Aufnahme ist zu kurz.')).toBeInTheDocument();
    expect(onRecording).not.toHaveBeenCalled();
  });

  it('waits while the page is busy with something else', async () => {
    const user = userEvent.setup();
    native.status = RUNNING;
    const view = await mount(false);
    await user.click(screen.getByRole('button', { name: 'Stoppen' }));
    // Said twice: on the page and to screen readers.
    expect((await screen.findAllByText(/Die Aufnahme ist gespeichert/)).length).toBeGreaterThan(0);
    expect(onRecording).not.toHaveBeenCalled();
    view.rerender(<MeetingRecorder isReady onRecording={onRecording} />);
    await waitFor(() => expect(onRecording).toHaveBeenCalledTimes(1));
  });

  it('takes the next meeting while the page shows or evaluates another one', async () => {
    const user = userEvent.setup();
    native.files = [MEETING];
    onRecording.mockReturnValueOnce(new Promise(() => {}));
    const view = await mount();
    await user.click(screen.getByRole('button', { name: 'Auswerten' }));
    view.rerender(<MeetingRecorder isReady={false} onRecording={onRecording} />);
    await act(async () => useMeetingStore.setState({ isRequested: true }));
    expect(screen.getByRole('checkbox', { name: /einverstanden/ })).toHaveFocus();
    await user.click(screen.getByRole('checkbox', { name: /einverstanden/ }));
    await user.click(screen.getByRole('button', { name: 'Meeting aufnehmen' }));
    expect(await screen.findByRole('button', { name: 'Stoppen' })).toBeEnabled();
  });

  it('says why a recording ended or did not start', async () => {
    const user = userEvent.setup();
    native.status = { ...IDLE, error: 'Der Speicherplatz reicht nicht.' };
    await mount();
    expect(screen.getByText('Der Speicherplatz reicht nicht.')).toBeInTheDocument();
    invoke.mockImplementationOnce(() => Promise.reject('Es ist kein Mikrofon angeschlossen.'));
    await user.click(screen.getByRole('checkbox', { name: /einverstanden/ }));
    await user.click(screen.getByRole('button', { name: 'Meeting aufnehmen' }));
    expect(await screen.findByText('Es ist kein Mikrofon angeschlossen.')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    native.files = [MEETING];
    const idle = await mount();
    expect(await axe(idle.container)).toHaveNoViolations();
    idle.unmount();
    native.status = RUNNING;
    const running = await mount();
    expect(await axe(running.container)).toHaveNoViolations();
  });
});
