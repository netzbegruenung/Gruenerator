import { COMPUTER_USE_MAX_CALLS, type ComputerUseResult } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  browserActionClientTool,
  isComputerUseTurn,
  withoutPageContent,
} from './computerUseClientTool.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { PersistedStep } from '../services/agenticLoop/types.js';

const state = {
  computerUse: { version: 1, runId: 'run-1' },
  enabledTools: {},
} as unknown as ChatGraphState;

const step = (result: Record<string, unknown>, id = 'c1'): PersistedStep => ({
  toolCallId: id,
  toolName: 'browser_action',
  args: { action: 'observe' },
  result,
});

const resolve = (
  args: Record<string, unknown>,
  priorSteps: PersistedStep[] = [],
  s: ChatGraphState = state
) => browserActionClientTool.resolve({ threadId: 't1', state: s, args, priorSteps });

const toToolResult = (result: unknown) =>
  browserActionClientTool.toToolResult({ result } as Parameters<
    typeof browserActionClientTool.toToolResult
  >[0]);

describe('browser_action', () => {
  it('exists only while the person has switched it on', async () => {
    expect(isComputerUseTurn(state)).toBe(true);
    const off = { enabledTools: {} } as unknown as ChatGraphState;
    expect(isComputerUseTurn(off)).toBe(false);
    expect(await resolve({ action: 'observe' }, [], off)).toHaveProperty('error');
  });

  it('hands the app one checked action for its run', async () => {
    expect(await resolve({ action: 'click', snapshotId: 's1', ref: 'e3', url: 'x' })).toEqual({
      clientArgs: { runId: 'run-1', action: { action: 'click', snapshotId: 's1', ref: 'e3' } },
    });
    expect(await resolve({ action: 'click', ref: 'e3' })).toHaveProperty('error');
  });

  it('stops asking once the run is used up or over', async () => {
    const used = Array.from({ length: COMPUTER_USE_MAX_CALLS }, () => step({ status: 'observed' }));
    expect(await resolve({ action: 'observe' }, used)).toHaveProperty('error');
    expect(await resolve({ action: 'observe' }, [step({ status: 'cancelled' })])).toHaveProperty(
      'error'
    );
  });

  it('gives the model the page as readable lines', async () => {
    const result: ComputerUseResult = {
      status: 'observed',
      snapshotId: 's1',
      elements: [
        { ref: 'e1', role: 'heading', text: '14.–20. Dezember 2026' },
        { ref: 'e2', role: 'button', text: 'Nächste Woche' },
      ],
    };
    expect(await toToolResult(result)).toEqual({
      toolResult: {
        status: 'observed',
        snapshotId: 's1',
        seite: '[e1] heading: 14.–20. Dezember 2026\n[e2] button: Nächste Woche',
      },
    });
  });

  it('marks everything but a fresh reading as failed', async () => {
    expect((await toToolResult({ status: 'outcome_unknown' })).ok).toBe(false);
    expect((await toToolResult({ error: 'kaputt' })).ok).toBe(false);
  });

  it('keeps the page out of what is stored', () => {
    const other: PersistedStep = { ...step({ seite: 'bleibt' }), toolName: 'web_search' };
    const stored = withoutPageContent([step({ status: 'observed', seite: 'PRUEFWERT' }), other]);
    expect(stored[0]?.result).toEqual({ status: 'observed' });
    expect(stored[1]).toBe(other);
  });
});
