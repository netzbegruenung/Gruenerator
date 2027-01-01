import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../stores/authStore';

import { listBrowserRecordings, useBrowserRecorder } from './browserRecorder';
import { fakeRecordings, FakeMediaRecorder, installFakeMicrophone, microphone } from './testing';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/ui', async (original) => ({
  ...(await original<object>()),
  toast: { error: toastError },
}));
vi.mock('./recordingStore', async (original) => ({
  ...(await original<object>()),
  recordingStore: (await import('./testing')).fakeRecordingStore,
}));
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const recorder = () => useBrowserRecorder.getState();
const flush = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
const speak = async (text: string) => {
  FakeMediaRecorder.last?.emit(text);
  await flush();
};

beforeEach(async () => {
  await recorder().discard();
  vi.clearAllMocks();
  fakeRecordings.clear();
  installFakeMicrophone();
});

describe('recording in the browser', () => {
  it('stores the sound while it is recorded, in order', async () => {
    await recorder().start('u1');
    expect(recorder().phase).toBe('recording');
    await speak('eins ');
    await speak('zwei ');
    expect([...fakeRecordings.values()][0]?.sound).toBe('eins zwei ');
    const recording = await recorder().stop();
    expect(recording).toMatchObject({ userId: 'u1', mimeType: 'audio/webm' });
    // The browser hands out the rest only after the stop.
    expect([...fakeRecordings.values()][0]?.sound).toBe('eins zwei rest');
    expect(microphone.isOn()).toBe(false);
  });

  it.each([
    ['NotAllowedError', /Erlaube es in den Einstellungen/],
    ['NotFoundError', /kein Mikrofon gefunden/],
  ])('creates nothing on %s', async (name, message) => {
    installFakeMicrophone(new DOMException('no', name));
    await recorder().start('u1');
    expect(recorder()).toMatchObject({ phase: 'idle' });
    expect(recorder().error).toMatch(message);
    expect(fakeRecordings.size).toBe(0);
  });

  it('discards for good', async () => {
    await recorder().start('u1');
    await speak('eins');
    await recorder().discard();
    expect(fakeRecordings.size).toBe(0);
    expect(microphone.isOn()).toBe(false);
  });

  it('keeps what it has when the microphone goes away', async () => {
    await recorder().start('u1');
    await speak('eins ');
    microphone.unplug();
    await flush();
    expect(recorder().phase).toBe('idle');
    expect(toastError.mock.calls[0]?.[0]).toMatch(/Mikrofon wurde getrennt/);
    expect(await listBrowserRecordings('u1')).toHaveLength(1);
  });

  it('warns before leaving only while it records', async () => {
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    await recorder().start('u1');
    expect(leave()).toBe(true);
    await recorder().stop();
    expect(leave()).toBe(false);
  });
});

describe('recordings in this browser', () => {
  const add = (id: string, userId: string, days = 0) =>
    fakeRecordings.set(id, {
      id,
      userId,
      startedAt: Math.floor(Date.now() / 1000) - days * 86_400,
      seconds: 60,
      mimeType: 'audio/webm',
      sound: 'x',
    });

  it('belong to one account and go after seven days', async () => {
    add('mine', 'u1');
    add('theirs', 'u2');
    add('old', 'u1', 8);
    expect((await listBrowserRecordings('u1')).map((r) => r.id)).toEqual(['mine']);
    expect([...fakeRecordings.keys()].sort()).toEqual(['mine', 'theirs']);
  });

  it('do not include the running one', async () => {
    await recorder().start('u1');
    expect(await listBrowserRecordings('u1')).toEqual([]);
  });
});

describe('signing out', () => {
  it.each(['logout', 'logout-emergency', 'delete-account'])(
    'turns the microphone off and leaves nothing behind (%s)',
    async (source) => {
      await recorder().start('u1');
      await speak('eins');
      useAuthStore.getState().clearAuth(source as never);
      await flush();
      expect(microphone.isOn()).toBe(false);
      await waitFor(() => expect(recorder().phase).toBe('idle'));
      expect(fakeRecordings.size).toBe(0);
      expect(invoke).not.toHaveBeenCalled();
    }
  );

  it('also stops a start that still waits for the permission', async () => {
    const allow = microphone.holdPermission();
    const starting = recorder().start('u1');
    useAuthStore.getState().clearAuth('logout');
    await flush();
    allow();
    await starting;
    expect(recorder().phase).toBe('idle');
    expect(microphone.isOn()).toBe(false);
    expect(fakeRecordings.size).toBe(0);
  });

  it('keeps everything when only the session ran out', async () => {
    await recorder().start('u1');
    await speak('eins');
    useAuthStore.getState().clearAuth('authq-guest');
    await flush();
    expect(recorder().phase).toBe('recording');
    expect(fakeRecordings.size).toBe(1);
  });
});
