/**
 * Die Freigabe-Pause speichert den Zustand der Schleife — samt der Markierung,
 * dass der Zug private Inhalte gelesen hat.
 */
import { describe, it, expect, vi } from 'vitest';

const { storeMock } = vi.hoisted(() => ({ storeMock: vi.fn(async () => true) }));

vi.mock('../services/toolApprovalStateStore.js', () => ({
  toolApprovalStateStore: { store: storeMock },
}));
vi.mock('../services/threadPersistenceService.js', () => ({
  createMessage: vi.fn(async () => undefined),
  finalizeAssistantMessage: vi.fn(async () => true),
  touchThread: vi.fn(async () => undefined),
}));
vi.mock('../../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import { markPrivateTurn } from '../services/privateTurn.js';

import { suspendForToolApproval } from './toolApprovalSuspend.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { SSEWriter } from '../services/sseHelpers.js';

describe('suspendForToolApproval', () => {
  it('trägt die Markierung privater Inhalte in den gespeicherten Zustand', async () => {
    const state = { intent: 'agentic' } as ChatGraphState;
    await markPrivateTurn({ state });

    await suspendForToolApproval({
      sse: { send: vi.fn(), end: vi.fn(), confirmCards: [] } as unknown as SSEWriter,
      threadId: 't1',
      classifiedState: state,
      requestContext: { userId: 'u1', processedMeta: [] } as never,
      pendingApproval: [],
      partialText: '',
      priorSteps: [],
      pendingId: 'msg-1',
      startTime: Date.now(),
    });

    expect(storeMock).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({
        classifiedState: expect.objectContaining({ privateContent: true }),
      })
    );
  });
});
