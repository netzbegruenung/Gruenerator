import { beforeEach, describe, expect, it, vi } from 'vitest';

import { discardMeetingsBeforeSignOut } from './meetingSignOut';
import { useMeetingStore } from './stores/meetingStore';

const { ask, invoke } = vi.hoisted(() => ({
  ask: vi.fn(),
  invoke: vi.fn<(command: string, args?: { id: string }) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

const initialStore = useMeetingStore.getState();
let onDisk: string[];
let running: string | null;

const discarded = () =>
  invoke.mock.calls.filter(([name]) => name === 'meeting_discard').map(([, args]) => args?.id);

beforeEach(() => {
  vi.clearAllMocks();
  useMeetingStore.setState(initialStore, true);
  onDisk = [];
  running = null;
  ask.mockResolvedValue(true);
  invoke.mockImplementation((command, args) => {
    switch (command) {
      case 'meeting_support':
        return Promise.resolve(true);
      case 'meeting_status':
        return Promise.resolve({ phase: running ? 'recording' : 'idle', id: running });
      case 'meeting_unfinished':
        return Promise.resolve(onDisk.map((id) => ({ id, startedAt: 1, seconds: 60 })));
      case 'meeting_stop':
        onDisk.push(running!);
        running = null;
        return Promise.resolve();
      case 'meeting_discard':
        onDisk = onDisk.filter((id) => id !== args?.id);
        return Promise.resolve();
      default:
        return Promise.reject(new Error(command));
    }
  });
});

describe('discardMeetingsBeforeSignOut', () => {
  it('does not ask without recordings', async () => {
    expect(await discardMeetingsBeforeSignOut()).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('deletes them after the warning', async () => {
    onDisk = ['a', 'b'];
    expect(await discardMeetingsBeforeSignOut()).toBe(true);
    expect(ask.mock.calls[0][0]).toContain('2 Meeting-Aufnahmen');
    expect(discarded()).toEqual(['a', 'b']);
  });

  it('keeps everything when the person cancels', async () => {
    onDisk = ['a'];
    running = 'r';
    ask.mockResolvedValue(false);
    useMeetingStore.setState({ finishedId: 'b', isDiscarding: false });
    expect(await discardMeetingsBeforeSignOut()).toBe(false);
    expect(useMeetingStore.getState()).toMatchObject({ finishedId: 'b', isDiscarding: false });
    expect(running).toBe('r');
    expect(discarded()).toEqual([]);
  });

  it('stops a running recording and hands it to nobody for evaluation', async () => {
    running = 'r';
    useMeetingStore.setState({ phase: 'recording', id: 'r' });
    const evaluated: unknown[] = [];
    const unsubscribe = useMeetingStore.subscribe(({ finishedId, isDiscarding }) => {
      if (finishedId && !isDiscarding) evaluated.push(finishedId);
    });
    // The page hears of the stop while the recording is being deleted.
    const native = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (command, args) => {
      const result = await native(command, args);
      if (command === 'meeting_stop') await useMeetingStore.getState().sync();
      return result;
    });
    expect(await discardMeetingsBeforeSignOut()).toBe(true);
    unsubscribe();
    expect(ask.mock.calls[0][0]).toContain('läuft noch');
    expect(discarded()).toEqual(['r']);
    expect(evaluated).toEqual([]);
  });

  it('stays signed in when a recording cannot be deleted', async () => {
    onDisk = ['a'];
    const native = invoke.getMockImplementation()!;
    invoke.mockImplementation((command, args) =>
      command === 'meeting_discard' ? Promise.reject('Kein Zugriff.') : native(command, args)
    );
    expect(await discardMeetingsBeforeSignOut()).toBe(false);
  });

  it('does not keep anyone signed in when the recordings cannot be listed', async () => {
    invoke.mockImplementation((command) =>
      command === 'meeting_support' ? Promise.resolve(true) : Promise.reject('kaputt')
    );
    expect(await discardMeetingsBeforeSignOut()).toBe(true);
  });
});
