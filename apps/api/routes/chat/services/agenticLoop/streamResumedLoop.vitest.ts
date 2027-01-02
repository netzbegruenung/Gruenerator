/**
 * Fortsetzung und pausierter Zug schicken dieselbe erste System-Nachricht
 * (#7152): dahinter rendert der Anbieter die Werkzeug-Schemata, ein anderes
 * Zeichen kostet den Prefix-Cache für beides.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { streamMock } = vi.hoisted(() => ({ streamMock: vi.fn() }));
vi.mock('./agenticRespondService.js', () => ({ streamAgenticResponse: streamMock }));

import { runAgenticAnswer } from '../../streamStages/responseAgentic.js';

import { streamResumedLoop } from './streamResumedLoop.js';

import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';

const RECALL = '## FRÜHERE GESPRÄCHE\nWindkraft in Köln';

function state(question: string): ChatGraphState {
  return {
    messages: [{ role: 'user', content: question }],
    intent: 'agentic',
    agentConfig: { identifier: 'test', systemRole: 'Du bist der Test-Agent.' },
    searchResults: [],
    citations: [],
    threadAttachments: [],
    userInstructions: 'Duz mich.',
    chatHistoryContext: RECALL,
    memoryEnabled: false,
  } as unknown as ChatGraphState;
}

interface SentPrompt {
  systemMessage: string;
  turnContext: string | null;
  turnPaste: string | null;
}
const sentPrompt = (): SentPrompt => {
  const { systemMessage, turnContext, turnPaste } = streamMock.mock.lastCall?.[0] as SentPrompt;
  return { systemMessage, turnContext, turnPaste };
};

async function normalTurn(question: string) {
  await runAgenticAnswer({
    sse: {},
    req: {},
    classifiedState: state(question),
    requestId: 'r1',
    actualThreadId: undefined,
    modelId: undefined,
    validMessages: [{ role: 'user', content: question }],
    contextWindowTokens: 128_000,
    threadToolHistory: null,
    lastUserText: question,
    buildTurnTrace: () => ({ name: 'chat-turn' }),
    turnSignal: new AbortController().signal,
  } as unknown as Parameters<typeof runAgenticAnswer>[0]);
  return sentPrompt();
}

async function resumedTurn(question: string) {
  await streamResumedLoop({
    finalState: state(question),
    requestContext: { userId: 'u1', validMessages: [{ role: 'user', content: question }] },
    partialText: '',
    reason: 'approval',
    requestId: 'r2',
    sse: {},
    req: {},
    threadId: 't1',
    resumeApproval: { priorSteps: [], approved: [], denied: [] },
  } as unknown as Parameters<typeof streamResumedLoop>[0]);
  return sentPrompt();
}

describe('streamResumedLoop — Prompt der Fortsetzung', () => {
  beforeEach(() => {
    streamMock
      .mockReset()
      .mockResolvedValue({ fullText: 'ok', steps: [], citations: [], sources: [] });
  });

  it('schickt dieselben System-Nachrichten wie der pausierte Zug', async () => {
    const question = 'Merk dir, dass ich in Köln wohne, und leg einen Termin an';
    const paused = await normalTurn(question);
    const resumed = await resumedTurn(question);
    expect(resumed).toEqual(paused);
  });

  it('hält alles Turnabhängige aus der ersten Nachricht heraus und verliert es nicht', async () => {
    const { systemMessage, turnContext } = await resumedTurn('Leg einen Termin an');
    for (const perTurn of ['Heutiges Datum:', 'Duz mich.', RECALL]) {
      expect(systemMessage).not.toContain(perTurn);
      expect(turnContext).toContain(perTurn);
    }
  });
});
