import { Toaster } from '@gruenerator/ui';
import { act, waitFor } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';
import { axe, renderWithProviders, screen } from '../../../test-utils';
import { RecordDialog } from '../../meetings/components/RecordDialog';
import { useMeetingSettingsStore } from '../stores/meetingSettingsStore';
import { useMeetingStore } from '../stores/meetingStore';

import MeetingIndicator from './MeetingIndicator';

const invoke = vi.hoisted(() =>
  vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>()
);
const native = vi.hoisted(() => ({ emit: {} as Record<string, (payload?: unknown) => void> }));
const submitRecording = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<void>>());
vi.mock('../../meetings/recorder/submissions', () => ({ submitRecording }));
vi.mock('../../../utils/platform', async (original) => ({
  ...(await original<object>()),
  isDesktopApp: () => true,
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (event: string, listener: (event: { payload: unknown }) => void) => {
    native.emit[event] = (payload) => listener({ payload });
    return Promise.resolve(() => {});
  },
}));

const IDLE = { phase: 'idle', id: null, seconds: 0, micLevel: 0, systemLevel: 0, error: null };
const RUNNING = { ...IDLE, phase: 'recording', id: 'm1', seconds: 65 };
const initialStore = useMeetingStore.getState();
let status: unknown = IDLE;
let shortcut: () => Promise<unknown> = () => Promise.resolve();

const signIn = (isAdmin: boolean) =>
  useAuthStore.setState({ user: { id: 'u1', is_admin: isAdmin } as never });
const calls = (command: string) =>
  invoke.mock.calls.filter(([name]) => name === command).map(([, args]) => args);

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

async function mount(route = '/chat') {
  const view = renderWithProviders(<MeetingIndicator />, { route });
  await act(async () => {});
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  useMeetingStore.setState(initialStore, true);
  status = IDLE;
  shortcut = () => Promise.resolve();
  useMeetingSettingsStore.setState({ isShortcutOn: true, asksInCalls: true });
  signIn(true);
  invoke.mockImplementation((command) => {
    switch (command) {
      case 'meeting_support':
        return Promise.resolve(true);
      case 'meeting_status':
        return Promise.resolve(status);
      case 'meeting_shortcut':
        return shortcut();
      case 'meeting_watch_calls':
        return Promise.resolve();
      case 'meeting_unfinished':
        return Promise.resolve([{ id: 'm1', startedAt: 1_800_000_000, seconds: 65 }]);
      case 'meeting_read':
        return Promise.resolve(new ArrayBuffer(8));
      case 'meeting_discard':
        return Promise.resolve();
      default:
        return Promise.reject(new Error(command));
    }
  });
});

/** The app with the page the recorder is on. */
async function mountApp() {
  renderWithProviders(
    <>
      <MeetingIndicator />
      <Path />
      <Routes>
        <Route path="/chat" element={null} />
        <Route path="/meetings" element={<RecordDialog onClose={() => {}} />} />
      </Routes>
    </>,
    { route: '/chat' }
  );
  await act(async () => {});
}

describe('the meeting shortcut', () => {
  it('opens the recorder with the focus on the consent and starts nothing', async () => {
    await mountApp();
    await act(async () => native.emit['meeting-open']());
    expect(screen.getByTestId('path')).toHaveTextContent('/meetings');
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /einverstanden/ })).toHaveFocus()
    );
    expect(calls('meeting_start')).toHaveLength(0);
  });

  it('evaluates a recording it stopped once, also when the recorder was closed', async () => {
    status = RUNNING;
    await mountApp();
    status = IDLE;
    await act(async () => {
      native.emit['meeting-changed']();
      native.emit['meeting-changed']();
    });
    await waitFor(() => expect(submitRecording).toHaveBeenCalledTimes(1));
    expect(submitRecording.mock.calls[0][1]).toBe('m1');
    expect(screen.getByTestId('path')).toHaveTextContent('/meetings/auswertung/m1');
  });

  it('keeps a recording until somebody who may evaluate it is signed in', async () => {
    status = RUNNING;
    await mountApp();
    await act(async () => useAuthStore.setState({ user: null }));
    status = IDLE;
    await act(async () => native.emit['meeting-changed']());
    expect(submitRecording).not.toHaveBeenCalled();
    await act(async () => signIn(true));
    await waitFor(() => expect(submitRecording).toHaveBeenCalledTimes(1));
  });

  it('belongs to instance admins and goes with the sign-out', async () => {
    signIn(false);
    await mountApp();
    expect(calls('meeting_shortcut')).not.toContainEqual({ enabled: true });
    await act(async () => signIn(true));
    expect(calls('meeting_shortcut').at(-1)).toEqual({ enabled: true });
    await act(async () => useAuthStore.setState({ user: null }));
    expect(calls('meeting_shortcut').at(-1)).toEqual({ enabled: false });
  });

  it('can be switched off, and says when another program uses it', async () => {
    const taken = 'Das Tastenkürzel ist schon von einem anderen Programm belegt.';
    shortcut = () => Promise.reject(taken);
    await mountApp();
    await act(async () => native.emit['meeting-open']());
    expect(await screen.findByText(taken)).toBeInTheDocument();
    shortcut = () => Promise.resolve();
    await act(async () => screen.getByRole('switch', { name: /Tastenkürzel/ }).click());
    expect(calls('meeting_shortcut').at(-1)).toEqual({ enabled: false });
    expect(screen.queryByText(taken)).not.toBeInTheDocument();
  });
});

describe('the question during a call', () => {
  const question = () => screen.queryByRole('region', { name: 'Gespräch erkannt' });
  const call = (isActive: boolean) => act(async () => native.emit['meeting-call'](isActive));

  it('comes with a call and goes with it', async () => {
    const { container } = await mount();
    expect(question()).not.toBeInTheDocument();
    await call(true);
    expect(question()).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    await call(false);
    expect(question()).not.toBeInTheDocument();
  });

  it('opens the recorder and starts nothing', async () => {
    await mountApp();
    await call(true);
    await act(async () => screen.getByRole('button', { name: 'Aufnehmen' }).click());
    expect(question()).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /einverstanden/ })).toHaveFocus()
    );
    expect(calls('meeting_start')).toHaveLength(0);
  });

  it('can be put off and switched off', async () => {
    await mount();
    await call(true);
    await act(async () => screen.getByRole('button', { name: 'Nicht jetzt' }).click());
    expect(question()).not.toBeInTheDocument();
    expect(calls('meeting_watch_calls')).toEqual([{ enabled: true }]);

    await call(true);
    await act(async () => screen.getByRole('button', { name: 'Nicht mehr fragen' }).click());
    expect(question()).not.toBeInTheDocument();
    expect(calls('meeting_watch_calls').at(-1)).toEqual({ enabled: false });
    expect(useMeetingSettingsStore.getState().asksInCalls).toBe(false);
  });

  it('does not come while a recording runs', async () => {
    status = RUNNING;
    await mount();
    await call(true);
    expect(question()).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Aufnahme läuft/ })).toBeInTheDocument();
    status = IDLE;
    await act(async () => native.emit['meeting-changed']());
    expect(question()).not.toBeInTheDocument();
  });

  it('is settled once a recording starts', async () => {
    await mount();
    await call(true);
    status = RUNNING;
    await act(async () => native.emit['meeting-changed']());
    status = IDLE;
    await act(async () => native.emit['meeting-changed']());
    expect(question()).not.toBeInTheDocument();
  });

  it('is only for instance admins', async () => {
    signIn(false);
    await mount();
    expect(calls('meeting_watch_calls')).not.toContainEqual({ enabled: true });
  });
});

describe('the reminder after a call', () => {
  const reminder = () => screen.queryByRole('region', { name: 'Gespräch vorbei' });
  const call = (isActive: boolean) => act(async () => native.emit['meeting-call'](isActive));

  it('comes when the call ends and stops nothing by itself', async () => {
    status = RUNNING;
    const { container } = await mount();
    await call(true);
    expect(reminder()).not.toBeInTheDocument();
    await call(false);
    expect(reminder()).toBeInTheDocument();
    expect(calls('meeting_stop')).toHaveLength(0);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('ends the recording on request', async () => {
    status = RUNNING;
    await mount();
    await call(false);
    invoke.mockImplementationOnce(() => {
      status = IDLE;
      return Promise.resolve('m1');
    });
    await act(async () => screen.getByRole('button', { name: 'Aufnahme beenden' }).click());
    expect(calls('meeting_stop')).toHaveLength(1);
    expect(reminder()).not.toBeInTheDocument();
  });

  it('goes back to the running recording', async () => {
    status = RUNNING;
    await mount();
    await call(false);
    await act(async () => screen.getByRole('button', { name: 'Weiter aufnehmen' }).click());
    expect(reminder()).not.toBeInTheDocument();
    expect(calls('meeting_stop')).toHaveLength(0);
    expect(screen.getByRole('link', { name: /Aufnahme läuft/ })).toBeInTheDocument();
  });

  it('also comes on the page of the recording', async () => {
    status = RUNNING;
    await mount('/meetings/aufnahme');
    await call(false);
    expect(reminder()).toBeInTheDocument();
  });

  it('goes when the next call begins', async () => {
    status = RUNNING;
    await mount();
    await call(false);
    await call(true);
    expect(reminder()).not.toBeInTheDocument();
  });

  it('does not come without a recording, and not in the next one', async () => {
    await mount();
    await call(false);
    expect(reminder()).not.toBeInTheDocument();
    status = RUNNING;
    await act(async () => native.emit['meeting-changed']());
    expect(reminder()).not.toBeInTheDocument();
    await call(false);
    status = IDLE;
    await act(async () => native.emit['meeting-changed']());
    status = { ...RUNNING, id: 'm2' };
    await act(async () => native.emit['meeting-changed']());
    expect(reminder()).not.toBeInTheDocument();
  });
});

describe('MeetingIndicator', () => {
  it('lets a signed-out person stop, by button and by shortcut', async () => {
    status = RUNNING;
    await mount('/meetings/aufnahme');
    await act(async () => useAuthStore.setState({ user: null }));
    expect(calls('meeting_shortcut').at(-1)).toEqual({ enabled: true });
    invoke.mockImplementationOnce(() => {
      status = IDLE;
      return Promise.resolve('m1');
    });
    await act(async () => screen.getByRole('button', { name: 'Aufnahme beenden' }).click());
    expect(calls('meeting_stop')).toHaveLength(1);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(calls('meeting_shortcut').at(-1)).toEqual({ enabled: false });
  });

  it('says so when a recording ends on its own', async () => {
    status = RUNNING;
    renderWithProviders(
      <>
        <Toaster />
        <MeetingIndicator />
      </>,
      { route: '/chat' }
    );
    await act(async () => {});
    status = { ...IDLE, error: 'Der Speicherplatz reicht nicht.' };
    await act(async () => native.emit['meeting-changed']());
    expect(await screen.findByText('Die Meeting-Aufnahme wurde beendet.')).toBeInTheDocument();
    expect(screen.getByText('Der Speicherplatz reicht nicht.')).toBeInTheDocument();
  });

  it('shows an interruption', async () => {
    status = { ...RUNNING, interrupted: true };
    await mount();
    expect(screen.getByRole('link', { name: /Aufnahme unterbrochen/ })).toBeInTheDocument();
  });

  it('shows a silent microphone', async () => {
    status = RUNNING;
    await mount();
    status = { ...RUNNING, seconds: 85, systemLevel: 0.3 };
    await act(async () => native.emit['meeting-changed']());
    expect(screen.getByRole('link', { name: /Mikrofon ohne Ton/ })).toBeInTheDocument();
    status = { ...RUNNING, seconds: 86, micLevel: 0.01 };
    await act(async () => native.emit['meeting-changed']());
    expect(screen.getByRole('link', { name: /Aufnahme läuft/ })).toBeInTheDocument();
  });

  it('shows a recording that already runs and leads to it', async () => {
    status = RUNNING;
    const { container } = await mount();
    expect(screen.getByRole('link', { name: /Aufnahme läuft\s*1:05/ })).toHaveAttribute(
      'href',
      '/meetings/aufnahme'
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

  it('leaves it to its own page to show the recording', async () => {
    status = RUNNING;
    const { container } = await mount('/meetings/aufnahme');
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing in an app without recordings', async () => {
    invoke.mockImplementation(() => Promise.reject('command not found'));
    const { container } = await mount();
    expect(container).toBeEmptyDOMElement();
  });
});
