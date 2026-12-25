import { describe, expect, it } from 'vitest';

import { chatResumeBodySchema, chatStreamBodySchema } from './chatGraph.js';
import {
  COMPUTER_USE_MAX_ELEMENTS,
  computerUseActionSchema,
  computerUseResultSchema,
} from './computerUse.js';

const accepts = (value: unknown) => computerUseActionSchema.safeParse(value).success;

describe('computerUseActionSchema', () => {
  it('accepts exactly the four actions with their fields', () => {
    expect(accepts({ action: 'observe' })).toBe(true);
    expect(accepts({ action: 'scroll' })).toBe(true);
    expect(accepts({ action: 'navigate', url: 'https://gruene.de' })).toBe(true);
    expect(accepts({ action: 'click', snapshotId: 's1', ref: 'e3' })).toBe(true);
  });

  it('rejects missing fields and unknown actions', () => {
    expect(accepts({ action: 'navigate' })).toBe(false);
    expect(accepts({ action: 'click', ref: 'e3' })).toBe(false);
    expect(accepts({ action: 'fill', snapshotId: 's1', ref: 'e3', text: 'x' })).toBe(false);
  });
});

describe('computerUseResultSchema', () => {
  it('caps the number of elements', () => {
    const elements = Array.from({ length: COMPUTER_USE_MAX_ELEMENTS + 1 }, (_, i) => ({
      ref: `e${i}`,
      role: 'text',
      text: 'x',
    }));
    expect(computerUseResultSchema.safeParse({ status: 'observed', elements }).success).toBe(false);
  });
});

describe('chat bodies', () => {
  const messages = [{ role: 'user', content: 'Hallo' }];

  it('carries the run on the stream request and stays valid without it', () => {
    const computerUse = { version: 1, runId: 'run-1' };
    expect(chatStreamBodySchema.parse({ messages, computerUse }).computerUse).toEqual(computerUse);
    expect(chatStreamBodySchema.safeParse({ messages }).success).toBe(true);
  });

  it('carries the pause id on the resume request', () => {
    const body = { threadId: 't1', toolName: 'browser_action', result: {}, clientToolTurnId: 'p1' };
    expect(chatResumeBodySchema.parse(body).clientToolTurnId).toBe('p1');
  });
});
