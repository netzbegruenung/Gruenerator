import { describe, expect, it } from 'vitest';

import { classifierNode } from './classifierNode.js';

import type { ChatGraphState } from '../types.js';

/** `agentConfig: undefined` lässt den Klassifikator werfen, der Rückfall greift. */
function degradedState(content: unknown): ChatGraphState {
  return {
    messages: [{ role: 'user', content }],
    agentConfig: undefined,
    enabledTools: {},
  } as unknown as ChatGraphState;
}

// #7146: Aus `convertToModelMessages` kommt der Text immer als Teile, nie als String.
describe('classifierNode — Rückfall nach einem Fehler', () => {
  it.each([
    ['Teile', [{ type: 'text', text: 'Erstelle ein Sharepic zur Windkraft' }]],
    ['String', 'Erstelle ein Sharepic zur Windkraft'],
  ])('liest den Auftrag aus %s', async (_form, content) => {
    const result = await classifierNode(degradedState(content));
    expect(result.classifierDegraded).toBe(true);
    expect(result.intent).toBe('sharepic');
  });
});
