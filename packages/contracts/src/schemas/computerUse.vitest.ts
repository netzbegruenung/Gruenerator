import { describe, expect, it } from 'vitest';

import {
  BROWSER_ACTION_TOOL,
  COMPUTER_USE_MAX_ELEMENTS,
  COMPUTER_USE_MAX_FILL_TEXT,
  COMPUTER_USE_MAX_TARGETS,
  COMPUTER_USE_VERSION,
  DESKTOP_ACTION_TOOL,
  computerUseActionSchema,
  computerUseRequestSchema,
  computerUseResultSchema,
  parseComputerUseResult,
} from './computerUse.js';
import { chatResumeBodySchema, chatStreamBodySchema } from './chatGraph.js';

describe('computerUseActionSchema', () => {
  it('accepts observe with only a targetId', () => {
    expect(
      computerUseActionSchema.safeParse({ action: 'observe', targetId: 'calendar' }).success
    ).toBe(true);
  });

  it('requires snapshotId and ref for click', () => {
    expect(
      computerUseActionSchema.safeParse({ action: 'click', targetId: 'calendar' }).success
    ).toBe(false);
    expect(
      computerUseActionSchema.safeParse({
        action: 'click',
        targetId: 'calendar',
        snapshotId: 's1',
        ref: 'e3',
      }).success
    ).toBe(true);
  });

  it('caps fill text and rejects unknown actions', () => {
    expect(
      computerUseActionSchema.safeParse({
        action: 'fill',
        targetId: 'doc',
        snapshotId: 's1',
        ref: 'e2',
        text: 'x'.repeat(COMPUTER_USE_MAX_FILL_TEXT + 1),
      }).success
    ).toBe(false);
    expect(computerUseActionSchema.safeParse({ action: 'shell', targetId: 'doc' }).success).toBe(
      false
    );
  });
});

describe('computerUseRequestSchema', () => {
  it('accepts a valid run with one browser target', () => {
    const parsed = computerUseRequestSchema.safeParse({
      version: COMPUTER_USE_VERSION,
      runId: 'run-4',
      targets: [{ id: 'calendar', kind: 'browser', actions: ['observe', 'click'] }],
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects more targets than the cap and wrong versions', () => {
    const targets = Array.from({ length: COMPUTER_USE_MAX_TARGETS + 1 }, (_, i) => ({
      id: `t${i}`,
      kind: 'desktop',
      actions: ['observe'],
    }));
    expect(computerUseRequestSchema.safeParse({ version: 1, runId: 'r', targets }).success).toBe(
      false
    );
    expect(
      computerUseRequestSchema.safeParse({
        version: 2,
        runId: 'r',
        targets: [{ id: 't', kind: 'browser', actions: ['observe'] }],
      }).success
    ).toBe(false);
  });
});

describe('computerUseResultSchema', () => {
  it('accepts an observed result with capped elements', () => {
    const parsed = computerUseResultSchema.safeParse({
      status: 'observed',
      targetId: 'calendar',
      snapshotId: 's2',
      elements: [{ ref: 'e6', role: 'heading', text: '21.–27. Dezember 2026' }],
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects more elements than the cap', () => {
    const elements = Array.from({ length: COMPUTER_USE_MAX_ELEMENTS + 1 }, (_, i) => ({
      ref: `e${i}`,
      role: 'button',
    }));
    expect(
      computerUseResultSchema.safeParse({ status: 'observed', targetId: 't', elements }).success
    ).toBe(false);
  });

  it('parseComputerUseResult returns null on garbage', () => {
    expect(parseComputerUseResult({ status: 'maybe' })).toBeNull();
    expect(parseComputerUseResult(null)).toBeNull();
    expect(parseComputerUseResult({ status: 'cancelled', targetId: 't' })?.status).toBe(
      'cancelled'
    );
  });
});

describe('chatGraph additive computerUse fields', () => {
  it('stream body accepts a computerUse block and stays valid without it', () => {
    const base = { messages: [{ role: 'user', content: 'hi' }] };
    expect(chatStreamBodySchema.safeParse(base).success).toBe(true);
    expect(
      chatStreamBodySchema.safeParse({
        ...base,
        clientTools: [BROWSER_ACTION_TOOL, DESKTOP_ACTION_TOOL],
        computerUse: {
          version: 1,
          runId: 'run-4',
          targets: [{ id: 'calendar', kind: 'browser', actions: ['observe', 'click'] }],
        },
      }).success
    ).toBe(true);
  });

  it('resume body accepts runId/clientToolTurnId and stays valid without them', () => {
    expect(chatResumeBodySchema.safeParse({ threadId: 't' }).success).toBe(true);
    expect(
      chatResumeBodySchema.safeParse({
        threadId: 't',
        toolName: BROWSER_ACTION_TOOL,
        result: { status: 'observed', targetId: 'calendar' },
        runId: 'run-4',
        clientToolTurnId: 'pause-2',
      }).success
    ).toBe(true);
  });
});
