/**
 * Tests für den Computer-Use-Store (Phase 2): Start/Stop gegen eine gemockte
 * Bridge, requestPayload-Form, und Gating der clientTools.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ComputerUseBridge } from '../runtime/computerUseBridge';
import { useChatConfigStore } from './chatConfigStore';
import { useComputerUseStore } from './computerUseStore';
import { getAvailableClientTools, getClientToolExecutor } from '../runtime/clientTools';

function mockBridge() {
  const bridge = {
    startRun: vi.fn(async () => 'run-abc'),
    execute: vi.fn(async () => ({ status: 'observed', targetId: 'chrome', snapshotId: 's1' })),
    stop: vi.fn(async () => undefined),
  } as unknown as ComputerUseBridge & {
    startRun: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  };
  useChatConfigStore.setState({ computerUse: bridge });
  return bridge;
}

describe('computerUseStore', () => {
  beforeEach(() => {
    useChatConfigStore.setState({ computerUse: undefined });
    useComputerUseStore.setState({
      active: false,
      runId: null,
      targets: [],
      error: null,
      starting: false,
    });
  });

  it('start aktiviert den Lauf mit runId und Zielen', async () => {
    const bridge = mockBridge();
    await useComputerUseStore.getState().start();
    const s = useComputerUseStore.getState();
    expect(s.active).toBe(true);
    expect(s.runId).toBe('run-abc');
    expect(bridge.startRun).toHaveBeenCalledOnce();
    expect(s.requestPayload()).toEqual({
      version: 1,
      runId: 'run-abc',
      targets: s.targets,
    });
  });

  it('start ohne Bridge setzt error und bleibt inaktiv', async () => {
    await useComputerUseStore.getState().start();
    expect(useComputerUseStore.getState().active).toBe(false);
    expect(useComputerUseStore.getState().error).toContain('nicht verfügbar');
    expect(useComputerUseStore.getState().requestPayload()).toBeUndefined();
  });

  it('stop ruft bridge.stop mit runId und räumt auf', async () => {
    const bridge = mockBridge();
    await useComputerUseStore.getState().start();
    await useComputerUseStore.getState().stop();
    expect(bridge.stop).toHaveBeenCalledWith('run-abc');
    expect(useComputerUseStore.getState().active).toBe(false);
    expect(useComputerUseStore.getState().requestPayload()).toBeUndefined();
  });

  it('clientTools meldet browser_action nur mit Bridge', () => {
    expect(getAvailableClientTools()).not.toContain('browser_action');
    mockBridge();
    expect(getAvailableClientTools()).toContain('browser_action');
    expect(getAvailableClientTools()).toContain('desktop_action');
  });

  it('Executor ruft die Bridge mit runId/toolCallId/action auf', async () => {
    const bridge = mockBridge();
    const execute = getClientToolExecutor('browser_action');
    expect(execute).toBeTruthy();
    const result = await execute?.(
      { runId: 'run-abc', toolCallId: 'step-1', action: { action: 'observe', targetId: 'chrome' } },
      { threadId: 't-1' }
    );
    expect(bridge.execute).toHaveBeenCalledWith('run-abc', 'step-1', {
      action: 'observe',
      targetId: 'chrome',
    });
    expect(result).toEqual({ status: 'observed', targetId: 'chrome', snapshotId: 's1' });
  });
});
