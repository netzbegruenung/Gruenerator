/** From the click on „Aufnehmen“ to the server: browser, Mac app and upload. */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Toaster } from '@gruenerator/ui';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../test-utils';
import { useMeetingNotesStore } from '../desktop/stores/meetingNotesStore';
import { useMeetingSettingsStore } from '../desktop/stores/meetingSettingsStore';
import { useMeetingStore } from '../desktop/stores/meetingStore';

import MeetingsHost from './components/MeetingsHost';
import MeetingsPage from './MeetingsPage';
import { useBrowserRecorder } from './recorder/browserRecorder';
import { useSubmissions } from './recorder/submissions';
import {
  FakeMediaRecorder,
  fakeRecordings,
  installFakeMicrophone,
  microphone,
} from './recorder/testing';

import type * as Platform from '../../utils/platform';

const invoke = vi.hoisted(() =>
  vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>()
);
const emit = vi.hoisted(() => ({}) as Record<string, (payload?: unknown) => void>);
const env = vi.hoisted(() => ({ isDesktop: false }));
const uploadAudio = vi.hoisted(() =>
  vi.fn<(file: File, onProgress: (percent: number) => void) => Promise<string>>()
);
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (event: string, listener: (event: { payload: unknown }) => void) => {
    emit[event] = (payload) => listener({ payload });
    return Promise.resolve(() => {});
  },
}));
vi.mock('../../utils/platform', async (original) => ({
  ...(await original<typeof Platform>()),
  isDesktopApp: () => env.isDesktop,
}));
vi.mock('../../utils/audioUpload', () => ({ uploadAudio }));
vi.mock('./recorder/recordingStore', async (original) => ({
  ...(await original<object>()),
  recordingStore: (await import('./recorder/testing')).fakeRecordingStore,
}));
vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const IDLE = { phase: 'idle', id: null, seconds: 0, micLevel: 0, systemLevel: 0, error: null };
const RUNNING = { ...IDLE, phase: 'recording', id: 'm1', seconds: 65, systemLevel: 0.3 };
const MAC_FILE = { id: 'm1', startedAt: 1_800_000_000, seconds: 65 };
const initialMeeting = useMeetingStore.getState();

let native: { status: Record<string, unknown>; files: (typeof MAC_FILE)[]; supported: boolean };
let meetings: Record<string, unknown>[];
let created: Record<string, unknown>[];
const calls = (command: string) => invoke.mock.calls.filter(([name]) => name === command);

const meeting = (over: Record<string, unknown>) => ({
  id: '11111111-1111-4111-8111-111111111111',
  slugSuffix: 'abc123',
  title: 'Fraktionssitzung',
  preview: 'Tempo 30.',
  startedAt: '2026-12-22T18:00:00.000Z',
  durationSeconds: 5520,
  status: 'ready',
  errorStep: null,
  error: null,
  isOwner: true,
  recordingId: 'x',
  source: 'browser',
  ...over,
});

const stored = (over: Partial<{ id: string; userId: string; seconds: number }> = {}) => ({
  id: 'b1',
  userId: 'u1',
  startedAt: Math.floor(Date.now() / 1000) - 60,
  seconds: 60,
  mimeType: 'audio/webm',
  sound: 'ton',
  ...over,
});

function Path() {
  const { pathname, search } = useLocation();
  return <output data-testid="path">{pathname + search}</output>;
}
const path = () => screen.getByTestId('path').textContent;

async function mount(route = '/meetings') {
  const view = renderWithProviders(
    <>
      <Toaster />
      <MeetingsHost />
      <Path />
      <Routes>
        <Route path="/meetings" element={<MeetingsPage />} />
        <Route path="*" element={null} />
      </Routes>
    </>,
    { route }
  );
  await act(async () => {});
  return view;
}

const consent = () => screen.findByRole('checkbox', { name: /einverstanden/ });
const button = (name: string | RegExp) => screen.findByRole('button', { name });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(async () => {
  await useBrowserRecorder.getState().discard();
  vi.clearAllMocks();
  fakeRecordings.clear();
  installFakeMicrophone();
  useSubmissions.setState({ byId: {} });
  useMeetingStore.setState(initialMeeting, true);
  useMeetingNotesStore.setState({ notes: {} });
  useMeetingSettingsStore.setState({ isShortcutOn: true, asksInCalls: true });
  useAuthStore.setState({ user: { id: 'u1', is_admin: true } as never });
  env.isDesktop = false;
  native = { status: IDLE, files: [], supported: true };
  meetings = [];
  created = [];
  uploadAudio.mockReset().mockResolvedValue('upload-1');
  server.use(
    http.get('http://localhost/api/meetings', () => HttpResponse.json({ meetings })),
    http.post('http://localhost/api/meetings', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      created.push(body);
      meetings = [
        meeting({ status: 'transcribing', recordingId: body.recordingId, source: body.source }),
      ];
      return HttpResponse.json({ id: 'x', slugSuffix: 'abc123' }, { status: 202 });
    })
  );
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
        native.files = [MAC_FILE];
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
      case 'meeting_shortcut':
      case 'meeting_watch_calls':
        return Promise.resolve();
      default:
        return Promise.reject(new Error(command));
    }
  });
});

describe('recording in the browser', () => {
  /** Recording for longer than two seconds without waiting for them. */
  const speak = () =>
    act(async () => {
      const now = performance.now();
      vi.spyOn(performance, 'now').mockReturnValue(now + 60_000);
      FakeMediaRecorder.last?.emit('ton');
    });

  it('says so when the browser stops recording by itself', async () => {
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    await user.click(await consent());
    await user.click(await button('Starten'));
    await speak();
    await act(async () => FakeMediaRecorder.last?.stop());
    expect(await screen.findByText(/Der Browser hat die Aufnahme beendet/)).toBeInTheDocument();
    expect(useBrowserRecorder.getState().phase).toBe('idle');
    expect(microphone.isOn()).toBe(false);
    expect([...fakeRecordings.values()][0]?.sound).toContain('ton');
  });

  it('turns the microphone off when the browser cannot start', async () => {
    vi.spyOn(FakeMediaRecorder.prototype, 'start').mockImplementationOnce(() => {
      throw new DOMException('x', 'NotSupportedError');
    });
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    await user.click(await consent());
    await user.click(await button('Starten'));
    expect(await screen.findByText(/Dieser Browser kann nicht aufnehmen/)).toBeInTheDocument();
    expect(useBrowserRecorder.getState().phase).toBe('idle');
    expect(microphone.isOn()).toBe(false);
    expect(fakeRecordings.size).toBe(0);
  });

  it('needs the consent, every time', async () => {
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    expect(await consent()).toHaveFocus();
    expect(await button('Starten')).toBeDisabled();
    await user.click(await consent());
    expect(await button('Starten')).toBeEnabled();
    await user.click(await button('Abbrechen'));
    await waitFor(async () => expect(await button('Aufnehmen')).toHaveFocus());
    await user.click(await button('Aufnehmen'));
    expect(await consent()).not.toBeChecked();
    expect(FakeMediaRecorder.last?.state).not.toBe('recording');
  });

  it('sends the recording after „Beenden“ and keeps the copy until there is a transcript', async () => {
    const { user, queryClient } = await mount();
    await user.click(await button('Aufnehmen'));
    await user.click(await consent());
    await user.click(await button('Starten'));
    expect(await screen.findByText('Aufnahme läuft')).toBeInTheDocument();
    await speak();
    await user.click(await button('Beenden'));
    vi.restoreAllMocks();
    await waitFor(() => expect(created).toHaveLength(1));
    const [id] = [...fakeRecordings.keys()];
    expect(created[0]).toMatchObject({
      recordingId: id,
      uploadId: 'upload-1',
      source: 'browser',
      consent: true,
    });
    expect(uploadAudio.mock.calls[0][0].name).toMatch(/^Meeting .*\.webm$/);
    expect(await screen.findByText('Wird erstellt')).toBeInTheDocument();
    expect(screen.queryByText('Noch nicht ausgewertet')).not.toBeInTheDocument();
    expect(fakeRecordings.size).toBe(1);

    meetings = [meeting({ status: 'analyzing', recordingId: id })];
    await act(() => queryClient.invalidateQueries({ queryKey: ['meetings'] }));
    await waitFor(() => expect(fakeRecordings.size).toBe(0));
  });

  it('asks before it discards', async () => {
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    await user.click(await consent());
    await user.click(await button('Starten'));
    await user.click(await button('Verwerfen'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Aufnahme verwerfen?' });
    expect(microphone.isOn()).toBe(true);
    await user.click(within(dialog).getByRole('button', { name: 'Verwerfen' }));
    await waitFor(() => expect(fakeRecordings.size).toBe(0));
    expect(microphone.isOn()).toBe(false);
    expect(created).toHaveLength(0);
  });

  it('says why it could not start', async () => {
    installFakeMicrophone(new DOMException('no', 'NotAllowedError'));
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    await user.click(await consent());
    await user.click(await button('Starten'));
    expect(await screen.findByText(/nicht auf das Mikrofon zugreifen/)).toBeInTheDocument();
  });

  it('keeps the recording when the upload fails, and tries again', async () => {
    fakeRecordings.set('b1', stored());
    uploadAudio.mockRejectedValueOnce(new Error('Keine Verbindung.'));
    const { user } = await mount();
    expect(await screen.findByText('Noch nicht ausgewertet')).toBeInTheDocument();
    expect(screen.getByText(/nach 7 Tagen und beim Abmelden gelöscht/)).toBeInTheDocument();
    await user.click(await button('Auswerten'));
    expect(await screen.findByText('Keine Verbindung.')).toBeInTheDocument();
    expect(fakeRecordings.size).toBe(1);
    await user.click(await button('Nochmal versuchen'));
    await waitFor(() => expect(created).toHaveLength(1));
  });

  it('does not offer the recording of another account', async () => {
    fakeRecordings.set('b1', stored({ userId: 'u2' }));
    await mount();
    expect(await screen.findByText(/Noch keine Meetings/)).toBeInTheDocument();
    expect(screen.queryByText('Noch nicht ausgewertet')).not.toBeInTheDocument();
  });

  it('does not send a recording under two seconds', async () => {
    fakeRecordings.set('b1', stored({ seconds: 1 }));
    const { user } = await mount();
    await user.click(await button('Auswerten'));
    expect(await screen.findByText('Die Aufnahme ist zu kurz.')).toBeInTheDocument();
    expect(uploadAudio).not.toHaveBeenCalled();
    expect(fakeRecordings.size).toBe(0);
  });

  it('deletes a leftover recording only after asking', async () => {
    fakeRecordings.set('b1', stored());
    const { user } = await mount();
    await user.click(await button('Löschen'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Aufnahme löschen?' });
    expect(fakeRecordings.size).toBe(1);
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(fakeRecordings.size).toBe(0));
    await waitFor(() =>
      expect(screen.queryByText('Noch nicht ausgewertet')).not.toBeInTheDocument()
    );
  });

  it('stays in sight on other pages and can be stopped there', async () => {
    await useBrowserRecorder.getState().start('u1');
    const { user } = await mount('/chat');
    expect(screen.getByRole('link', { name: /Aufnahme läuft/ })).toHaveAttribute(
      'href',
      '/meetings?aufnehmen=1'
    );
    await speak();
    await user.click(await button('Aufnahme beenden'));
    vi.restoreAllMocks();
    await waitFor(() => expect(created).toHaveLength(1));
    expect(path()).toBe('/meetings');
  });

  it('sends a failed transcription again from the copy', async () => {
    fakeRecordings.set('b1', stored());
    meetings = [
      meeting({
        status: 'failed',
        errorStep: 'transcription',
        error: 'Das Transkript konnte nicht erstellt werden.',
        recordingId: 'b1',
      }),
    ];
    const { user } = await mount();
    expect(await screen.findByText(/konnte nicht erstellt werden/)).toBeInTheDocument();
    expect(screen.queryByText('Noch nicht ausgewertet')).not.toBeInTheDocument();
    await user.click(await button('Nochmal versuchen'));
    await waitFor(() => expect(created[0]).toMatchObject({ recordingId: 'b1' }));
  });
});

describe('an upload', () => {
  const choose = async (file: File) => {
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    await act(async () => fireEvent.change(input, { target: { files: [file] } }));
  };

  it('needs a file and the consent', async () => {
    const { user } = await mount();
    await user.click(await button('Hochladen'));
    expect(screen.getByText(/Audio bis 500 MB, Video bis 3 GB/)).toBeInTheDocument();
    await user.click(await consent());
    const send = () => button('Auswerten');
    expect(await send()).toBeDisabled();
    await choose(new File(['x'], 'sitzung.mp3', { type: 'audio/mpeg', lastModified: 0 }));
    expect(await screen.findByText('sitzung.mp3')).toBeInTheDocument();
    await user.click(await consent());
    expect(await send()).toBeDisabled();
    await user.click(await consent());
    await user.click(await send());
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({
      source: 'upload',
      consent: true,
      startedAt: '1970-01-01T00:00:00.000Z',
      durationSeconds: null,
    });
  });

  it('shows how far it is, outside the dialog', async () => {
    let finish: (id: string) => void = () => {};
    uploadAudio.mockImplementation((_file, onProgress) => {
      onProgress(40);
      return new Promise((resolve) => (finish = resolve));
    });
    const { user } = await mount();
    await user.click(await button('Hochladen'));
    await choose(new File(['x'], 'sitzung.mp3', { type: 'audio/mpeg' }));
    await user.click(await consent());
    await user.click(await button('Auswerten'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/40 %/)).toBeInTheDocument();
    await act(async () => finish('upload-1'));
    await waitFor(() => expect(created).toHaveLength(1));
  });

  it('asks for the file again when nothing on this device has it', async () => {
    meetings = [
      meeting({
        status: 'failed',
        errorStep: 'transcription',
        error: 'Fehler.',
        recordingId: 'r9',
      }),
    ];
    const { user } = await mount();
    await user.click(await button('Nochmal versuchen'));
    expect(await screen.findByRole('dialog', { name: 'Aufnahme hochladen' })).toBeInTheDocument();
    await choose(new File(['x'], 'sitzung.mp3', { type: 'audio/mpeg' }));
    await user.click(await consent());
    await user.click(await button('Auswerten'));
    await waitFor(() => expect(created[0]).toMatchObject({ recordingId: 'r9' }));
  });
});

describe('recording in the Mac app', () => {
  beforeEach(() => {
    env.isDesktop = true;
  });
  const tick = async (status: Record<string, unknown>) => {
    native.status = status;
    await act(async () => emit['meeting-changed']());
  };

  it('needs the consent before every start and sends the recording', async () => {
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    expect(await button('Starten')).toBeDisabled();
    await user.click(await consent());
    await user.click(await button('Starten'));
    expect(calls('meeting_start')).toHaveLength(1);
    await user.type(await screen.findByRole('textbox', { name: /Stichworte/ }), 'Radweg');
    await user.click(await button('Beenden'));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({ recordingId: 'm1', source: 'mac', notes: 'Radweg' });
    const [file] = uploadAudio.mock.calls[0];
    expect(file.name).toMatch(/^Meeting \d{4}-\d\d-\d\d \d\d\.\d\d\.m4a$/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The Mac keeps its copy until there is a transcript.
    expect(calls('meeting_discard')).toHaveLength(0);
  });

  it('sends nothing off that stops because of the sign-out', async () => {
    native.files = [MAC_FILE];
    await mount('/chat');
    await tick(RUNNING);
    act(() => useMeetingStore.setState({ isSigningOut: true }));
    await tick(IDLE);
    expect(useMeetingStore.getState().finishedId).toBe('m1');
    act(() => useMeetingStore.setState({ finishedId: null, isSigningOut: false }));
    await act(async () => {});
    expect(uploadAudio).not.toHaveBeenCalled();
    expect(path()).toBe('/chat');
  });

  it('deletes copy and notes once there is a transcript', async () => {
    native.files = [MAC_FILE];
    useMeetingNotesStore.getState().write('m1', 'Radweg');
    meetings = [meeting({ status: 'ready', recordingId: 'm1', source: 'mac' })];
    await mount('/chat');
    await waitFor(() =>
      expect(calls('meeting_discard')).toEqual([['meeting_discard', { id: 'm1' }]])
    );
    expect(useMeetingNotesStore.getState().notes).toEqual({});
  });

  it('shows a running recording after a reload, with the notes', async () => {
    native.status = RUNNING;
    useMeetingNotesStore.getState().write('m1', 'Radweg');
    await mount('/meetings?aufnehmen=1');
    expect(await screen.findByText('1:05')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Stichworte/ })).toHaveValue('Radweg');
  });

  it('pauses and continues', async () => {
    native.status = RUNNING;
    const { user } = await mount('/meetings?aufnehmen=1');
    await user.click(await button('Pause'));
    await user.click(await button('Fortsetzen'));
    expect(calls('meeting_pause').map(([, args]) => args)).toEqual([
      { paused: true },
      { paused: false },
    ]);
  });

  it('hints at silent system audio and a missing microphone', async () => {
    native.status = { ...RUNNING, seconds: 0, systemLevel: 0 };
    await mount('/meetings?aufnehmen=1');
    await tick({ ...RUNNING, seconds: 19, systemLevel: 0 });
    expect(screen.queryByText(/kein Ton an/)).not.toBeInTheDocument();
    await tick({ ...RUNNING, seconds: 20, systemLevel: 0 });
    expect(screen.getByText(/Systemeinstellungen/)).toBeInTheDocument();
    await tick({ ...RUNNING, seconds: 21, systemLevel: 0.2, interrupted: true });
    expect(screen.queryByText(/kein Ton an/)).not.toBeInTheDocument();
    expect(screen.getByText('Aufnahme unterbrochen')).toBeInTheDocument();
    expect(screen.getByText(/Mikrofon liefert keinen Ton/)).toBeInTheDocument();
  });

  it('says why a recording did not start', async () => {
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    await user.click(await consent());
    invoke.mockImplementationOnce(() => Promise.reject('Es ist kein Mikrofon angeschlossen.'));
    await user.click(await button('Starten'));
    expect(await screen.findByText('Es ist kein Mikrofon angeschlossen.')).toBeInTheDocument();
  });

  it('offers what is left on the Mac and deletes the notes with it', async () => {
    native.files = [MAC_FILE];
    useMeetingNotesStore.getState().write('m1', 'Radweg');
    const { user } = await mount();
    expect(await screen.findByText(/liegen nur auf deinem Mac/)).toBeInTheDocument();
    expect(uploadAudio).not.toHaveBeenCalled();
    await user.click(await button('Löschen'));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(calls('meeting_discard')).toHaveLength(1));
    expect(useMeetingNotesStore.getState().notes).toEqual({});
  });

  it('records with the browser where the app cannot', async () => {
    native.supported = false;
    const { user } = await mount();
    await user.click(await button('Aufnehmen'));
    expect(await screen.findByText('Aufgenommen wird nur dein Mikrofon.')).toBeInTheDocument();
  });
});

it('has no axe violations in the dialogs', async () => {
  fakeRecordings.set('b1', stored());
  const { user, baseElement } = await mount('/meetings?aufnehmen=1');
  await consent();
  expect(await axe(baseElement)).toHaveNoViolations();
  await user.click(await button('Abbrechen'));
  await user.click(await button('Hochladen'));
  expect(await axe(baseElement)).toHaveNoViolations();
  await user.click(await button('Abbrechen'));
  env.isDesktop = true;
});
