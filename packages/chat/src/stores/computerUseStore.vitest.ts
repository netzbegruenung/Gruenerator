import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAvailableClientTools } from '../runtime/clientTools';

import { useChatConfigStore } from './chatConfigStore';
import { useAgentStore } from './chatStore';
import { useComputerUseStore } from './computerUseStore';

import type { ComputerUseResult } from '@gruenerator/contracts';

const observed: ComputerUseResult = { status: 'observed', snapshotId: 's1', elements: [] };
const bridge = { start: vi.fn(), execute: vi.fn(), stop: vi.fn() };
const store = () => useComputerUseStore.getState();
const openThread = (id: string | null) => useAgentStore.setState({ currentThreadId: id });
const observe = { runId: 'run-1', action: { action: 'observe' } };

beforeEach(() => {
  vi.clearAllMocks();
  bridge.start.mockResolvedValue('run-1');
  bridge.execute.mockResolvedValue(observed);
  bridge.stop.mockResolvedValue(undefined);
  openThread('t1');
  useChatConfigStore.setState({ computerUse: bridge });
});

afterEach(() => {
  store().stop();
});

describe('computerUseStore', () => {
  it('offers the run only to the chat it was started in', async () => {
    expect(getAvailableClientTools()).not.toContain('browser_action');
    await store().start();
    expect(getAvailableClientTools()).toContain('browser_action');
    expect(store().requestFor('t1')).toEqual({ version: 1, runId: 'run-1' });
    expect(store().requestFor('t2')).toBeUndefined();
  });

  it('follows a draft into its thread', async () => {
    openThread(null);
    await store().start();
    store().bindDraft('t9');
    openThread('t9');
    expect(store().requestFor('t9')).toBeDefined();
    expect(bridge.stop).not.toHaveBeenCalled();
  });

  it('ends when the person opens another chat, also from a draft', async () => {
    openThread(null);
    await store().start();
    openThread('t2');
    expect(store().runId).toBeNull();
    expect(bridge.stop).toHaveBeenCalledWith('run-1');
  });

  it('drops a run that was granted after the person left the chat', async () => {
    bridge.start.mockImplementation(async () => {
      openThread('t2');
      return 'run-1';
    });
    await store().start();
    expect(store().runId).toBeNull();
    expect(bridge.stop).toHaveBeenCalledWith('run-1');
  });

  it('passes on why Chrome is not available', async () => {
    bridge.start.mockRejectedValue('Chrome ist noch nicht freigegeben.');
    await expect(store().start()).rejects.toBe('Chrome ist noch nicht freigegeben.');
    expect(store()).toMatchObject({ runId: null, starting: false });
  });

  it('runs a step with its call id', async () => {
    await store().start();
    const result = await store().execute(observe, { threadId: 't1', toolCallId: 'c1' });
    expect(result).toEqual(observed);
    expect(bridge.execute).toHaveBeenCalledWith('run-1', 'c1', { action: 'observe' });
  });

  it('refuses steps of another run or chat', async () => {
    await store().start();
    const foreignRun = { ...observe, runId: 'run-0' };
    for (const [args, threadId] of [
      [foreignRun, 't1'],
      [observe, 't2'],
    ] as const) {
      const result = await store().execute(args, { threadId, toolCallId: 'c1' });
      expect(result.status).toBe('cancelled');
    }
    expect(bridge.execute).not.toHaveBeenCalled();
  });

  it('ends with the answer the person stops', async () => {
    await store().start();
    const answer = new AbortController();
    bridge.execute.mockImplementation(async () => {
      answer.abort();
      return observed;
    });
    await store().execute(observe, { threadId: 't1', toolCallId: 'c1', signal: answer.signal });
    expect(bridge.stop).toHaveBeenCalledWith('run-1');
  });

  it('switches off when the app says the run is over', async () => {
    await store().start();
    bridge.execute.mockResolvedValue({ status: 'cancelled' });
    await store().execute(observe, { threadId: 't1', toolCallId: 'c1' });
    expect(store().runId).toBeNull();
  });
});
