import { beforeEach, describe, expect, it, vi } from 'vitest';

import { awaitingConfirmation, CONFIRM_PENDING_HINT } from '../awaitingConfirmation.js';
import { toToolSteps, type ToolStepRow } from '../threadToolProjections.js';

import { buildToolReplay } from './catalogAssembly.js';

import type { PersistedConfirmAction } from '@gruenerator/contracts';
import type { ToolSet } from 'ai';

const getStrict = vi.fn<(threadId: string, actionId: string) => Promise<unknown>>();

vi.mock('../pendingActionStore.js', () => ({
  pendingActionStore: {
    getStrict: (threadId: string, actionId: string) => getStrict(threadId, actionId),
  },
}));

function card(actionId: string, status: PersistedConfirmAction['status']): PersistedConfirmAction {
  return { actionId, status } as PersistedConfirmAction;
}

function rowWith(
  cards: PersistedConfirmAction[] | undefined,
  toolName = 'friend_einstellungen',
  result = awaitingConfirmation('Die Bestätigungskarte für die Einstellungen liegt bereit.')
): ToolStepRow {
  return {
    toolCalls: [{ toolCallId: 'c1', toolName, args: { aktion: 'aendern' }, result }],
    ...(cards && { confirmActions: cards }),
  };
}

/** What the model reads as the result of the earlier call. */
async function replayedResult(row: ToolStepRow): Promise<string> {
  const messages = await buildToolReplay({
    threadId: 't1',
    tools: {
      friend_einstellungen: {},
      notebooks: {},
      edit_document_text: {},
    } as unknown as ToolSet,
    toolHistory: { toolSteps: (limit = 6) => toToolSteps([row], limit) } as never,
    onError: (message) => {
      throw new Error(message);
    },
  });
  const [part] = messages[1].content as { output: { value: string } }[];
  return part.output.value;
}

describe('buildToolReplay — confirm cards of earlier turns (#6969)', () => {
  beforeEach(() => {
    getStrict.mockReset();
    getStrict.mockResolvedValue({ actionId: 'a1' });
  });

  it('no longer tells the model to announce a ready card', async () => {
    const result = await replayedResult(rowWith([card('a1', 'open')]));
    expect(result).not.toContain(CONFIRM_PENDING_HINT);
    expect(result).not.toContain('liegt bereit');
    expect(result).toContain('wartet noch auf den Klick');
    expect(result).toContain('braucht einen neuen Aufruf');
  });

  it('calls an undecided card expired once its pending action is gone', async () => {
    getStrict.mockResolvedValue(null);
    expect(await replayedResult(rowWith([card('a1', 'open')]))).toContain('abgelaufen');
  });

  it('keeps the card open when Redis cannot answer', async () => {
    getStrict.mockRejectedValue(new Error('redis down'));
    expect(await replayedResult(rowWith([card('a1', 'open')]))).toContain(
      'wartet noch auf den Klick'
    );
  });

  it.each([
    ['confirmed', 'bestätigt'],
    ['rejected', 'abgelehnt'],
  ] as const)('reports a %s card without asking Redis', async (status, word) => {
    expect(await replayedResult(rowWith([card('a1', status)]))).toContain(word);
    expect(getStrict).not.toHaveBeenCalled();
  });

  it('only counts when the cards of one answer differ', async () => {
    const result = await replayedResult(
      rowWith([card('a1', 'open'), card('a2', 'confirmed'), card('a3', 'open')])
    );
    expect(result).toContain('2 offen, 1 bestätigt und ausgeführt');
  });

  it('claims no state for rows saved without cards', async () => {
    const result = await replayedResult(rowWith(undefined));
    expect(result).toContain('früher eine Bestätigungskarte gezeigt');
    expect(result).not.toContain('liegt bereit');
  });

  it('fits the digest of an action tool', async () => {
    const result = await replayedResult(rowWith([card('a1', 'open')], 'edit_document_text'));
    expect(result).toContain('braucht einen neuen Aufruf, sonst gibt es keine Karte dafür.');
  });

  it('leaves a question asked in the text alone', async () => {
    const question = {
      needsConfirmation: true,
      note: 'Wirklich löschen? Frage die Person und rufe erst nach ihrer Zustimmung mit confirm=true erneut auf.',
    };
    expect(JSON.parse(await replayedResult(rowWith(undefined, 'notebooks', question)))).toEqual(
      question
    );
  });
});
