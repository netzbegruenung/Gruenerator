import { describe, expect, it, vi } from 'vitest';

import { applySinglePassOutputGuards } from './singlePassOutputGuards.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

vi.mock('../../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

/** Only the fields the guards read; everything else stays absent. */
function stateOf(partial: Partial<ChatGraphState>): ChatGraphState {
  return { intent: 'direct', searchResults: [], citations: [], ...partial } as ChatGraphState;
}

const ANNOUNCED =
  'Ich habe das Karussell für mehr Klimaschutz in Alfter mit vier Folien erstellt.\n\nSoll ich noch etwas anpassen?';

describe('applySinglePassOutputGuards', () => {
  it('returns the very same text when no guard has anything to remove', () => {
    const out = applySinglePassOutputGuards({
      text: 'Hallo! Wobei kann ich helfen?',
      finalState: stateOf({}),
      producedArtifact: false,
      logPrefix: '[Test]',
    });
    expect(out).toEqual({ text: 'Hallo! Wobei kann ich helfen?', changed: false });
  });

  it('removes a citation number the turn has no source for', () => {
    const out = applySinglePassOutputGuards({
      text: 'Die Grünen fordern mehr Radwege [7].',
      finalState: stateOf({ intent: 'search' }),
      producedArtifact: false,
      logPrefix: '[Test]',
    });
    expect(out.changed).toBe(true);
    expect(out.text).not.toContain('[7]');
    expect(out.text).toContain('Die Grünen fordern mehr Radwege');
  });

  it('removes a creation claim on a prose turn that built nothing', () => {
    const out = applySinglePassOutputGuards({
      text: ANNOUNCED,
      finalState: stateOf({ intent: 'direct' }),
      producedArtifact: false,
      logPrefix: '[Test]',
    });
    expect(out).toEqual({ text: 'Soll ich noch etwas anpassen?', changed: true });
  });

  it('keeps the creation claim when the turn did produce an artifact', () => {
    const out = applySinglePassOutputGuards({
      text: ANNOUNCED,
      finalState: stateOf({ intent: 'direct' }),
      producedArtifact: true,
      logPrefix: '[Test]',
    });
    expect(out).toEqual({ text: ANNOUNCED, changed: false });
  });

  it('keeps the creation claim on a turn that is not plain prose', () => {
    const out = applySinglePassOutputGuards({
      text: ANNOUNCED,
      finalState: stateOf({ intent: 'search' }),
      producedArtifact: false,
      logPrefix: '[Test]',
    });
    expect(out).toEqual({ text: ANNOUNCED, changed: false });
  });
});
