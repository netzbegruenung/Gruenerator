import { describe, it, expect, vi } from 'vitest';

import { type PendingAction } from '../../../agents/langgraph/ChatGraph/types.js';

const query = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => [{ title: 'Antrag Radverkehr' }]));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('./pendingActionStore.js', () => ({ pendingActionStore: { store: vi.fn() } }));

const { buildPendingAction, emitConfirmAction, MIN_MODIFY_DOC_CONTENT_CHARS } =
  await import('./confirmActionService.js');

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
