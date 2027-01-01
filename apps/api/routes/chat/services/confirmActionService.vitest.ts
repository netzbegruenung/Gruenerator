import { describe, it, expect, vi } from 'vitest';

import { type PendingAction } from '../../../agents/langgraph/ChatGraph/types.js';

const query = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => [{ title: 'Antrag Radverkehr' }]));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
const getDecision = vi.fn(async (_threadId: string, _actionId: string): Promise<unknown> => null);
const getStrict = vi.fn(async (_threadId: string, _actionId: string): Promise<unknown> => null);
vi.mock('./pendingActionStore.js', () => ({
  pendingActionStore: {
    store: vi.fn(),
    getDecision: (threadId: string, actionId: string) => getDecision(threadId, actionId),
    getStrict: (threadId: string, actionId: string) => getStrict(threadId, actionId),
  },
}));

const {
  buildPendingAction,
  emitConfirmAction,
  loadConfirmCard,
  persistedConfirmCards,
  MIN_MODIFY_DOC_CONTENT_CHARS,
} = await import('./confirmActionService.js');

const base = {
  threadId: 'thread-1',
  userId: 'user-1',
  searchQuery: null,
  boardIds: undefined,
  documentSubtype: null,
};

const document = (chars: number): string => 'Absatz mit echtem Inhalt. '.repeat(chars);

describe('buildPendingAction — modify_doc content floor', () => {
  it('carries a full document through as the new content', () => {
    const fullText = document(40);
    const action = buildPendingAction({
      ...base,
      intent: 'modify_doc',
      fullText,
      docMentionIds: ['doc-1'],
    });

    expect(action?.type).toBe('modify_doc');
    expect(action).toMatchObject({ payload: { docId: 'doc-1', newContent: fullText } });
  });

  it('suppresses the action when the answer is a confirmation sentence', () => {
    // The exact failure mode: with ARTEFACT_CONFIRM_ONLY on this intent the
    // model answers in one line, and that line would replace the document.
    const action = buildPendingAction({
      ...base,
      intent: 'modify_doc',
      fullText: 'Das Ziel wurde auf 100 Teilnehmende angepasst und „Entwurf v2" ergänzt.',
      docMentionIds: ['doc-1'],
    });

    expect(action).toBeNull();
  });

  it('measures the floor on trimmed text', () => {
    const action = buildPendingAction({
      ...base,
      intent: 'modify_doc',
      fullText: `${' '.repeat(500)}Erledigt.${' '.repeat(500)}`,
      docMentionIds: ['doc-1'],
    });

    expect(action).toBeNull();
  });

  it('leaves save_as_doc untouched — its content is regenerated, not the answer', () => {
    const action = buildPendingAction({
      ...base,
      intent: 'save_as_doc',
      fullText: 'Ich lege das als Dokument an.',
      docMentionIds: undefined,
    });

    expect(action?.type).toBe('save_as_doc');
  });

  it('keeps the floor well below any real document', () => {
    expect(MIN_MODIFY_DOC_CONTENT_CHARS).toBeLessThan(1000);
  });
});

describe('emitConfirmAction — card metadata', () => {
  const emit = async () => {
    const send = vi.fn();
    await emitConfirmAction({
      sse: { send } as never,
      actualThreadId: 'thread-1',
      userId: 'user-1',
      fullText: document(40),
      finalState: { intent: 'modify_doc' } as never,
      classifiedState: { searchQuery: null, docMentionIds: ['doc-1'] } as never,
    });
    const payload = send.mock.calls.find(([event]) => event === 'confirm_action')?.[1] as {
      metadata: Array<{ key: string; value: string }>;
    };
    return payload.metadata;
  };

  it('names the document by title, not by its UUID (#4460)', async () => {
    expect(await emit()).toEqual([{ key: 'Dokument', value: 'Antrag Radverkehr' }]);
  });

  it('falls back to the id when the title lookup fails', async () => {
    query.mockRejectedValueOnce(new Error('db down'));
    expect(await emit()).toEqual([{ key: 'Dokument', value: 'doc-1' }]);
  });
});

describe('emitToolConfirmAction — several cards in one answer', () => {
  const pending = (n: number): PendingAction => ({
    actionId: `action-${n}`,
    threadId: 'thread-1',
    userId: 'user-1',
    title: 'Karte hinzufügen',
    preview: `Karte ${n}`,
    createdAt: 0,
    type: 'modify_board',
    payload: { boardId: 'board-1', rows: [{ title: `Karte ${n}` }], responseText: '' },
  });

  const writer = async (list: boolean) => {
    const { createNullSSE } = await import('./sseHelpers.js');
    const sse = createNullSSE();
    sse.setConfirmActionList(list);
    const sent: string[] = [];
    const send = sse.send.bind(sse);
    sse.send = ((event: string, data: unknown) => {
      if (event === 'confirm_action') sent.push((data as { actionId: string }).actionId);
      send(event as never, data as never);
    }) as typeof sse.send;
    return { sse, sent };
  };

  it('emits every card to a client that renders a list (live 10.12.2026: 13 cards, 1 arrived)', async () => {
    const { emitToolConfirmAction } = await import('./confirmActionService.js');
    const { sse, sent } = await writer(true);
    for (let n = 1; n <= 3; n++) await emitToolConfirmAction(sse, pending(n), []);
    expect(sent).toEqual(['action-1', 'action-2', 'action-3']);
  });

  it('refuses the second card to a shipped client that keeps only the last one', async () => {
    const { emitToolConfirmAction } = await import('./confirmActionService.js');
    const { EndgueltigerWerkzeugFehler } = await import('../agents/toolFailure.js');
    const { sse, sent } = await writer(false);
    await emitToolConfirmAction(sse, pending(1), []);
    await expect(emitToolConfirmAction(sse, pending(2), [])).rejects.toBeInstanceOf(
      EndgueltigerWerkzeugFehler
    );
    expect(sent).toEqual(['action-1']);
  });

  it('tells the model the action has not run yet', async () => {
    const { awaitingConfirmation } = await import('./awaitingConfirmation.js');
    const result = awaitingConfirmation('Bestätigung angefordert.', { fileCount: 2 });
    expect(result).toMatchObject({ ok: true, needsConfirmation: true, fileCount: 2 });
    expect(String(result.note)).toContain('Noch NICHT ausgeführt');
  });
});

describe('persistedConfirmCards — die Reload-Hälfte der Karten (#6838)', () => {
  it('stamps every collected wire card as open, without touching the payload', async () => {
    const cards = await persistedConfirmCards('thread-1', [
      {
        actionId: 'action-1',
        type: 'save_as_doc',
        title: 'Dokument erstellen',
        threadId: 'thread-1',
      },
      { actionId: 'action-2', type: 'modify_board', title: 'Board bearbeiten' },
    ]);
    expect(cards).toEqual([
      {
        actionId: 'action-1',
        type: 'save_as_doc',
        title: 'Dokument erstellen',
        threadId: 'thread-1',
        status: 'open',
      },
      { actionId: 'action-2', type: 'modify_board', title: 'Board bearbeiten', status: 'open' },
    ]);
  });

  it('collects the cards a turn emitted through the SSE writer', async () => {
    const { createNullSSE } = await import('./sseHelpers.js');
    const { emitToolConfirmAction } = await import('./confirmActionService.js');
    const sse = createNullSSE();
    const pending = (n: number): PendingAction => ({
      actionId: `action-${n}`,
      threadId: 'thread-1',
      userId: 'user-1',
      title: 'Karte hinzufügen',
      preview: `Karte ${n}`,
      createdAt: 0,
      type: 'modify_board',
      payload: { boardId: 'board-1', rows: [], responseText: '' },
    });
    await emitToolConfirmAction(sse, pending(1), []);
    await emitToolConfirmAction(sse, pending(2), []);
    expect(sse.confirmCards.map((c) => c.actionId)).toEqual(['action-1', 'action-2']);
    const stored = await persistedConfirmCards('thread-1', sse.confirmCards);
    expect(stored.map((c) => c.status)).toEqual(['open', 'open']);
  });

  it('keeps a decision made while the answer was still streaming', async () => {
    getDecision.mockResolvedValueOnce({ status: 'confirmed', resultUrl: '/document/d1' });
    const cards = await persistedConfirmCards('thread-1', [
      { actionId: 'action-1', type: 'save_as_doc', title: 'Dokument erstellen' },
    ]);
    expect(getDecision).toHaveBeenLastCalledWith('thread-1', 'action-1');
    expect(cards[0]).toMatchObject({ status: 'confirmed', resultUrl: '/document/d1' });
  });
});

describe('the details offered on a design card belong to one person', () => {
  const proposal = {
    kind: 'card' as const,
    designs: ['karte' as const],
    page: { name: 'Kim Beispiel' },
    suggestions: [
      {
        id: 'vorschlag-1',
        field: 'telefon' as const,
        value: '0171 5550000',
        origin: { kind: 'chat' as const, label: 'Privater Chat' },
        preselected: false,
      },
    ],
  };
  const card = {
    actionId: 'action-1',
    type: 'create_site_form' as const,
    title: 'Design wählen',
    siteForm: proposal,
  };
  const pending = { userId: 'owner', type: 'create_site_form', payload: { proposal } };

  it('never stores them in the message', async () => {
    const [stored] = await persistedConfirmCards('thread-1', [card]);
    expect(stored!.siteForm).toEqual({ ...proposal, suggestions: [] });
    expect(JSON.stringify(stored)).not.toContain('0171');
  });

  it('gives them back to the owner while the card is open, and to nobody else', async () => {
    const [stored] = await persistedConfirmCards('thread-1', [card]);
    getStrict.mockResolvedValue(pending);
    expect((await loadConfirmCard('thread-1', stored!, 'owner')).siteForm).toEqual(proposal);
    expect((await loadConfirmCard('thread-1', stored!, 'other')).siteForm?.suggestions).toEqual([]);
  });

  it('keeps the card open without them when the store is down, and expires a lost one', async () => {
    const [stored] = await persistedConfirmCards('thread-1', [card]);
    getStrict.mockRejectedValueOnce(new Error('redis'));
    expect(await loadConfirmCard('thread-1', stored!, 'owner')).toEqual(stored);
    getStrict.mockResolvedValueOnce(null);
    expect(await loadConfirmCard('thread-1', stored!, 'owner')).toMatchObject({
      status: 'expired',
    });
  });
});
