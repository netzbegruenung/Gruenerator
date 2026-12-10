import { convertToModelMessages, type UIMessage } from 'ai';
import { describe, it, expect } from 'vitest';

import {
  CONTEXT_CONFIG,
  contentToUIParts,
  getPruningBudget,
  sanitizeContentPartsForModel,
  fairShare,
  sanitizeUIFileParts,
} from './messageHelpers.js';

describe('getPruningBudget', () => {
  it('falls back to the ceiling when the window is unknown', () => {
    expect(getPruningBudget()).toBe(CONTEXT_CONFIG.MAX_CONTEXT_TOKENS);
    expect(getPruningBudget(undefined)).toBe(CONTEXT_CONFIG.MAX_CONTEXT_TOKENS);
  });

  it('stays below the window on the 32k lanes (verdigado-pro, gemma4-31b)', () => {
    // The regression this function exists for: a flat global budget pruned
    // these lanes to more than their model can accept.
    const budget = getPruningBudget(32768);
    expect(budget).toBeLessThan(32768);
    expect(budget).toBe(19937); // floor(32768 * 0.7) - 3000
  });

  it('scales with large windows instead of capping at a global ceiling', () => {
    // No ceiling anymore: 128k Mistral lanes may use their share of the window.
    expect(getPruningBudget(128000)).toBe(86600); // floor(128000 * 0.7) - 3000
  });

  it('never prunes below the floor for tiny declared windows', () => {
    expect(getPruningBudget(4096)).toBe(8000);
  });

  it('leaves a small system message to the 30 % headroom', () => {
    expect(getPruningBudget(128000, 20_000)).toBe(86600);
  });

  it('takes a large system message out of the history, not the window (#4204)', () => {
    // A notebook source block of 60k on a 128k fallback: the share alone would
    // send 86.6k of history on top, 149.6k in all.
    expect(getPruningBudget(128000, 60_000)).toBe(65000); // 128000 - 3000 - 60000
  });
});

describe('fairShare', () => {
  it('splits evenly when the floor is not binding', () => {
    expect(fairShare(12, 3, 3)).toBe(4);
    expect(fairShare(9000, 1500, 3)).toBe(3000);
  });

  it('holds the floor instead of starving an item when N is large', () => {
    // The reason this exists: without a floor, a 3-file comparison degrades
    // toward zero per file as N grows instead of staying usable.
    expect(fairShare(12, 3, 10)).toBe(3);
    expect(fairShare(5000, 1500, 10)).toBe(1500);
  });

  it('gives the whole budget to a single item', () => {
    expect(fairShare(9000, 1500, 1)).toBe(9000);
  });

  it('falls back to the floor for a non-positive item count', () => {
    expect(fairShare(9000, 1500, 0)).toBe(1500);
  });
});

describe('sanitizeContentPartsForModel', () => {
  it('keeps tool-result parts on role:tool messages', () => {
    const messages = [
      {
        role: 'tool',
        content: [{ type: 'tool-result', toolCallId: 'c1', toolName: 'search', output: 'hit' }],
      },
    ];

    const [sanitized] = sanitizeContentPartsForModel(messages as never);

    // Dropping this part would blank the result and orphan the matching tool-call.
    expect(sanitized.content).toHaveLength(1);
    expect((sanitized.content as Array<{ type: string }>)[0].type).toBe('tool-result');
  });

  it('still strips unsupported parts from user messages', () => {
    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'hallo' },
          { type: 'file', name: 'x.pdf' },
        ],
      },
    ];

    const [sanitized] = sanitizeContentPartsForModel(messages as never);

    expect(sanitized.content).toHaveLength(1);
  });
});

describe('sanitizeUIFileParts', () => {
  it('drops file parts without a url so convertToModelMessages cannot throw', () => {
    // What the composer merges in for a pasted-text attachment.
    const { messages, droppedFileParts } = sanitizeUIFileParts([
      {
        role: 'user',
        parts: [
          { type: 'text', text: 'fasse das zusammen' },
          { type: 'file', name: 'Eingefügter Text.txt', mimeType: 'text/plain', data: 'abc' },
        ],
      },
    ]);

    expect(droppedFileParts).toBe(1);
    expect(messages[0].parts).toEqual([{ type: 'text', text: 'fasse das zusammen' }]);
  });

  it('keeps valid file parts and returns untouched messages by identity', () => {
    const input = [
      {
        role: 'user',
        parts: [
          { type: 'file', url: 'https://example.org/a.pdf', mediaType: 'application/pdf' },
          { type: 'file', providerReference: 'ref_1', mediaType: 'application/pdf' },
        ],
      },
    ];

    const { messages, droppedFileParts } = sanitizeUIFileParts(input);

    expect(droppedFileParts).toBe(0);
    expect(messages[0]).toBe(input[0]);
  });
});

describe('contentToUIParts', () => {
  it('turns a content-only message into one convertToModelMessages accepts (#6487)', async () => {
    const wire = [
      { role: 'user', content: 'Hallo' },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Hi' },
          { type: 'image', image: 'x' },
        ],
      },
    ];
    const normalized = contentToUIParts(wire);
    expect(normalized).toEqual([
      { role: 'user', parts: [{ type: 'text', text: 'Hallo' }] },
      { role: 'assistant', parts: [{ type: 'text', text: 'Hi' }] },
    ]);
    await expect(convertToModelMessages(wire as unknown as UIMessage[])).rejects.toThrow();
    const model = await convertToModelMessages(normalized as unknown as UIMessage[]);
    expect(model.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('leaves UIMessages with parts untouched', () => {
    const msg = { id: 'a', role: 'user', parts: [{ type: 'text', text: 'x' }], content: 'y' };
    expect(contentToUIParts([msg])[0]).toBe(msg);
  });
});
