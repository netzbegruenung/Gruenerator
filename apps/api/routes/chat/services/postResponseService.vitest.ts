/**
 * Turn-persistence tests for persistResumedResponse (resume path, WP-B).
 *
 * Focus: the finalize-else-insert switch — a pendingMessageId flips the
 * placeholder row to 'complete' (finalizeAssistantMessage); its absence falls
 * back to createMessage; and a vanished row (finalize miss) is NOT re-inserted
 * and skips the post-persist side effects. threadPersistenceService is mocked
 * so we assert the branch taken rather than hitting Postgres.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const createMessage = vi.fn();
const finalizeAssistantMessage = vi.fn();
const touchThread = vi.fn();
const setThreadToolContext = vi.fn();
const saveThreadAttachment = vi.fn();
const embedThreadAttachmentForRag = vi.fn();
const threadNeedsTitle = vi.fn();
const generateThreadTitle = vi.fn();
const isThreadTemporary = vi.fn();
const upsertThreadRecallPoint = vi.fn(async () => undefined);

const logged: unknown[][] = [];
vi.mock('../../../utils/logger.js', () => {
  const record = (...args: unknown[]) => void logged.push(args);
  return { createLogger: () => ({ info: record, warn: record, error: record, debug: record }) };
});

vi.mock('./threadPersistenceService.js', () => ({
  createMessage,
  finalizeAssistantMessage,
  isThreadTemporary,
  touchThread,
  setThreadToolContext,
}));

vi.mock('../../../services/chat/threadTitleService.js', () => ({
  threadNeedsTitle,
  generateThreadTitle,
}));
vi.mock('../../../services/chat/threadRecallEmbeddingService.js', () => ({
  upsertThreadRecallPoint,
}));

const notifyTeamChatTurn = vi.fn(async () => undefined);
vi.mock('../../../services/notifications/groupChatNotifications.js', () => ({
  notifyTeamChatTurn,
}));

vi.mock('./attachmentPersistenceService.js', () => ({
  saveThreadAttachment,
  embedThreadAttachmentForRag,
  RAG_ATTACHMENT_THRESHOLD_CHARS: 20_000,
}));

const { persistAssistantResponse, persistResumedResponse, persistSuspendedTurnAttachments } =
  await import('./postResponseService.js');

// Minimal ChatGraphState-shaped stub — persistResumedResponse only reads
// intent/searchCount/citations/searchResults/computedResult(+Fresh) off it.
const finalState = {
  intent: 'direct',
  searchCount: 0,
  citations: [],
  searchResults: [],
} as unknown as Parameters<typeof persistResumedResponse>[0]['finalState'];

const base = {
  threadId: 'thread-1',
  fullText: 'Die Antwort.',
  finalState,
  classifiedState: finalState,
};

beforeEach(() => {
  createMessage.mockReset().mockResolvedValue(undefined);
  finalizeAssistantMessage.mockReset().mockResolvedValue(true);
  touchThread.mockReset().mockResolvedValue(undefined);
  setThreadToolContext.mockReset().mockResolvedValue(undefined);
  saveThreadAttachment.mockReset().mockResolvedValue('attachment-1');
  embedThreadAttachmentForRag.mockReset().mockResolvedValue('doc-new');
  threadNeedsTitle.mockReset().mockResolvedValue(false);
  generateThreadTitle.mockReset().mockResolvedValue('Titel');
  isThreadTemporary.mockReset().mockResolvedValue(false);
  upsertThreadRecallPoint.mockClear();
});

/**
 * Zwei Stellen vektorisieren denselben Anhang: `enrichContext` VOR der Antwort
 * und diese Persistenz DANACH. Bis zum 13.08.2026 wussten sie nichts
 * voneinander — jede legte eine eigene Qdrant-id an, und `getThreadAttachments`
 * reichte dem nächsten Turn beide Kopien zurück. Gemessen: acht ids für eine
 * .docx über vier Turns, `material=286075c` für 57.215 Zeichen Text.
 *
 * Die Naht ist `meta.documentId`. Ist sie gesetzt, hat es schon jemand getan.
 */
describe('Anhänge werden nicht zweimal eingebettet', () => {
  const grosserText = 'x'.repeat(57_215);
  const meta = (over: Record<string, unknown> = {}) => ({
    name: 'Grundlagenpapier.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: 676_042,
    isImage: false,
    extractedText: grosserText,
    ...over,
  });

  it('bettet nicht erneut ein, wenn enrichContext es schon getan hat', async () => {
    await persistResumedResponse({
      ...base,
      userId: 'user-1',
      processedMeta: [meta({ documentId: '61f23708-516b-48c9-b977-404610b77bf2' })] as never,
    });

    expect(embedThreadAttachmentForRag).not.toHaveBeenCalled();
    // …und die vorhandene id steht in der Zeile, sonst fände sie kein
    // Folge-Turn wieder und der zweite Schreiber wäre nur verschoben.
    expect(saveThreadAttachment.mock.calls[0]![0]).toMatchObject({
      documentId: '61f23708-516b-48c9-b977-404610b77bf2',
    });
  });

  it('bettet weiterhin ein, wenn niemand es getan hat (Resume-Pfad)', async () => {
    await persistResumedResponse({
      ...base,
      userId: 'user-1',
      processedMeta: [meta()] as never,
    });

    expect(embedThreadAttachmentForRag).toHaveBeenCalledTimes(1);
    expect(saveThreadAttachment.mock.calls[0]![0]).not.toHaveProperty('documentId');
  });

  it('lässt einen kleinen Anhang unvektorisiert', async () => {
    await persistResumedResponse({
      ...base,
      userId: 'user-1',
      processedMeta: [meta({ extractedText: 'x'.repeat(3_000) })] as never,
    });

    expect(embedThreadAttachmentForRag).not.toHaveBeenCalled();
  });
});

/**
 * Ein pausierender Zug (Freigabe, Browser-Werkzeug, Rückfrage) speichert seine
 * Anhänge schon beim Pausieren — der Browser holt die Tabellen-Bytes für Pyodide
 * von dort, bevor der Zug zu Ende ist. Das Ende des Zuges speichert danach noch
 * einmal; doppelte Zeilen verhindert `saveThreadAttachment` selbst über
 * (thread_id, content_hash) — siehe attachmentDedupe.vitest.ts.
 */
describe('persistSuspendedTurnAttachments', () => {
  const xlsx = {
    name: 'test.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sizeBytes: 1234,
    isImage: false,
    extractedText: 'Name;Geburtstag',
    fileData: 'UEsDBA==',
  };

  it('speichert die Bytes des Turns am User-Turn', async () => {
    await persistSuspendedTurnAttachments('thread-1', {
      userId: 'user-1',
      userMessageId: 'user-msg-1',
      processedMeta: [xlsx] as never,
    });

    expect(saveThreadAttachment).toHaveBeenCalledTimes(1);
    expect(saveThreadAttachment.mock.calls[0]![0]).toMatchObject({
      threadId: 'thread-1',
      userId: 'user-1',
      messageId: 'user-msg-1',
      name: 'test.xlsx',
      fileData: 'UEsDBA==',
    });
  });

  it('wirft nicht, wenn das Speichern scheitert — die Pause geht trotzdem raus', async () => {
    saveThreadAttachment.mockRejectedValue(new Error('db down'));
    await expect(
      persistSuspendedTurnAttachments('thread-1', {
        userId: 'user-1',
        processedMeta: [xlsx] as never,
      })
    ).resolves.toBeUndefined();
  });

  it('tut ohne Anhänge nichts', async () => {
    await persistSuspendedTurnAttachments('thread-1', { userId: 'user-1', processedMeta: [] });
    expect(saveThreadAttachment).not.toHaveBeenCalled();
  });
});

describe('persistResumedResponse turn persistence', () => {
  it('finalizes the placeholder row when pendingMessageId is given', async () => {
    await persistResumedResponse({ ...base, pendingMessageId: 'pending-1' });

    expect(finalizeAssistantMessage).toHaveBeenCalledTimes(1);
    const [id, content, metadata] = finalizeAssistantMessage.mock.calls[0];
    expect(id).toBe('pending-1');
    expect(content).toBe('Die Antwort.');
    expect((metadata as { resumed?: boolean }).resumed).toBe(true);
    expect(createMessage).not.toHaveBeenCalled();
    expect(touchThread).toHaveBeenCalledWith('thread-1');
  });

  it('inserts a new message when no pendingMessageId is given', async () => {
    await persistResumedResponse(base);

    expect(createMessage).toHaveBeenCalledTimes(1);
    const [threadId, role, content] = createMessage.mock.calls[0];
    expect(threadId).toBe('thread-1');
    expect(role).toBe('assistant');
    expect(content).toBe('Die Antwort.');
    expect(finalizeAssistantMessage).not.toHaveBeenCalled();
    expect(touchThread).toHaveBeenCalledWith('thread-1');
  });

  it('inserts a new message when pendingMessageId is null (degraded path)', async () => {
    await persistResumedResponse({ ...base, pendingMessageId: null });

    expect(createMessage).toHaveBeenCalledTimes(1);
    expect(finalizeAssistantMessage).not.toHaveBeenCalled();
  });

  it('does NOT re-insert, skips side effects, and reports discarded:true when the placeholder vanished', async () => {
    finalizeAssistantMessage.mockResolvedValueOnce(false);

    const outcome = await persistResumedResponse({ ...base, pendingMessageId: 'pending-gone' });

    expect(finalizeAssistantMessage).toHaveBeenCalledTimes(1);
    expect(createMessage).not.toHaveBeenCalled();
    expect(touchThread).not.toHaveBeenCalled();
    // `ok: true` alone is indistinguishable from a real success — callers
    // need `discarded` to tell the client instead of leaving it waiting.
    expect(outcome).toEqual({ ok: true, discarded: true });
  });
});

/**
 * A thread whose FIRST turn paused on an interrupt is still unnamed when the
 * resume finishes — the client's generate-title call saw only the placeholder
 * row and skipped it (#3794). The resume has to seed the title itself.
 */
describe('persistResumedResponse names a thread that is still unnamed', () => {
  it('seeds the title from the paused turn and the resumed answer', async () => {
    threadNeedsTitle.mockResolvedValue(true);

    await persistResumedResponse({ ...base, pendingMessageId: 'pending-1', userText: 'Frage?' });

    expect(generateThreadTitle).toHaveBeenCalledWith('thread-1', 'Frage?', 'Die Antwort.', {
      imageGenerated: false,
      waitForAi: true,
    });
  });

  it('logs no part of the message or the answer', async () => {
    threadNeedsTitle.mockResolvedValue(true);
    logged.length = 0;
    await persistResumedResponse({
      ...base,
      userId: 'user-1',
      userText: 'Zahnarzttermin Quittenweg eintragen',
      fullText: 'Eingetragen: Holunderpraxis.',
    });
    await vi.waitFor(() => expect(generateThreadTitle).toHaveBeenCalled());
    const everything = JSON.stringify(logged);
    expect(everything).toContain('Triggering title generation');
    for (const marker of ['Zahnarzttermin', 'Quittenweg', 'Holunderpraxis']) {
      expect(everything).not.toContain(marker);
    }
  });

  it('leaves an already named thread alone', async () => {
    await persistResumedResponse({ ...base, pendingMessageId: 'pending-1', userText: 'Frage?' });

    expect(generateThreadTitle).not.toHaveBeenCalled();
  });

  it('gives a temporary chat no title, no tags and no recall point', async () => {
    threadNeedsTitle.mockResolvedValue(true);
    isThreadTemporary.mockResolvedValue(true);

    await persistResumedResponse({ ...base, pendingMessageId: 'pending-1', userText: 'Frage?' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(generateThreadTitle).not.toHaveBeenCalled();
    expect(upsertThreadRecallPoint).not.toHaveBeenCalled();
  });

  it('skips title, tags and recall when the temporary flag cannot be read', async () => {
    threadNeedsTitle.mockResolvedValue(true);
    isThreadTemporary.mockRejectedValue(new Error('pool down'));

    await persistResumedResponse({ ...base, pendingMessageId: 'pending-1', userText: 'Frage?' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(generateThreadTitle).not.toHaveBeenCalled();
    expect(upsertThreadRecallPoint).not.toHaveBeenCalled();
  });

  it('does not seed when the placeholder vanished', async () => {
    threadNeedsTitle.mockResolvedValue(true);
    finalizeAssistantMessage.mockResolvedValueOnce(false);

    await persistResumedResponse({ ...base, pendingMessageId: 'gone', userText: 'Frage?' });

    expect(threadNeedsTitle).not.toHaveBeenCalled();
    expect(generateThreadTitle).not.toHaveBeenCalled();
  });
});

/**
 * The resume path used to drop createdDocument while the normal path persisted
 * it, so an artifact created on a resumed turn lost its card on reload AND left
 * the thread's sticky pointer on the previous turn's artifact.
 */
describe('persistResumedResponse keeps a created artifact', () => {
  const createdDocument = {
    documentId: 'b3b6f307-90b7-465a-a5fe-d76ae8a0d69c.pdf',
    title: 'Fact Sheet',
    subtype: 'pdf',
    url: '/api/chat-service/compute-assets/b3b6f307-90b7-465a-a5fe-d76ae8a0d69c.pdf',
  };

  it('persists createdDocument so the card rehydrates on reload', async () => {
    await persistResumedResponse({ ...base, createdDocument });

    const [, , , metadata] = createMessage.mock.calls[0];
    expect((metadata as { createdDocument?: unknown }).createdDocument).toEqual(createdDocument);
  });

  it('writes the sticky tool context the next turn classifies against', async () => {
    await persistResumedResponse({ ...base, createdDocument });

    expect(setThreadToolContext).toHaveBeenCalledWith('thread-1', {
      kind: 'pdf',
      ref: createdDocument.documentId,
      label: 'Fact Sheet',
    });
  });

  it('leaves the pointer untouched on a plain turn', async () => {
    await persistResumedResponse(base);

    expect(setThreadToolContext).not.toHaveBeenCalled();
  });
});

describe('persistAssistantResponse — browser session', () => {
  const session = (status: 'running' | 'done' | 'failed') => ({
    id: 'b1',
    startUrl: 'https://example.org/',
    status,
    steps: [],
    screenshots: [],
    summary: '',
  });
  const persistWith = (status: 'running' | 'done' | 'failed') =>
    persistAssistantResponse({
      threadId: 'thread-1',
      userId: 'user-1',
      fullText: 'Die Antwort.',
      finalState: { ...finalState, browserSession: session(status) },
      classifiedState: finalState,
      generatedImage: null,
      sharepicVariants: [],
      isNewThread: false,
      lastUserMessage: { role: 'user', content: 'x' },
      processedMeta: [],
      requestId: 'r1',
      pendingMessageId: 'pending-1',
    });

  it('stores a session that never got its end as failed, not running', async () => {
    // A turn cut mid-run leaves `running` on the state; persisted as is, a
    // reload would show a browser run that never ends.
    await persistWith('running');
    const metadata = finalizeAssistantMessage.mock.calls[0]![2] as {
      browserSession?: { status: string };
    };
    expect(metadata.browserSession?.status).toBe('failed');
  });

  it('keeps a finished session as it is', async () => {
    await persistWith('done');
    const metadata = finalizeAssistantMessage.mock.calls[0]![2] as {
      browserSession?: { status: string };
    };
    expect(metadata.browserSession?.status).toBe('done');
  });
});

/**
 * Two doors create the same artifacts: the single-pass `runCreateTurn` (its
 * pointer and metadata come from the `ArtifactSpec`) and the loop's fat tools
 * (they leave `createdDocument` / `createdPdfSpec` / `createdBoard` on the state,
 * and this persistence derives the rest). A follow-up turn must find the same
 * pointer whichever door built the artifact — the loop board used to leave none.
 */
describe('loop door persists what the single-pass spec would', async () => {
  const {
    BOARD_SPEC,
    EXPLAINABLE_SPEC,
    PDF_SPEC,
    PRESENTATION_SPEC,
    SHEET_SPEC,
    makeDocumentSpec,
  } = await import('./artifactKinds.js');

  const doc = (subtype: string, documentId = 'doc-1') => ({
    documentId,
    title: 'Radwege',
    subtype,
    url: `/office/${documentId}`,
  });
  const pdfSpec = { kind: 'merkblatt' };
  const board = { boardId: 'board-1', title: 'Wahlkampf', boardGeneratedStructure: {} };

  type Case = {
    name: string;
    state: Record<string, unknown>;
    createdDocument?: ReturnType<typeof doc>;
    expected: { kind: string; ref: string; label: string };
    metadata: Record<string, unknown>;
  };
  const pointerOf = <T>(
    spec: { contextKind: unknown; ref(r: T): { ref: string; label: string } },
    r: T
  ) => ({
    kind:
      typeof spec.contextKind === 'function'
        ? (spec.contextKind as (r: T) => string)(r)
        : spec.contextKind,
    ...spec.ref(r),
  });
  const pdfResult = { document: doc('pdf', 'a.pdf'), spec: pdfSpec } as never;
  const cases: Case[] = [
    {
      name: 'sheet',
      state: {},
      createdDocument: doc('sheets'),
      expected: pointerOf(SHEET_SPEC, doc('sheets')) as never,
      metadata: { createdDocument: doc('sheets') },
    },
    {
      name: 'presentation',
      state: {},
      createdDocument: doc('presentation'),
      expected: pointerOf(PRESENTATION_SPEC, doc('presentation')) as never,
      metadata: { createdDocument: doc('presentation') },
    },
    {
      name: 'document',
      state: {},
      createdDocument: doc('text'),
      expected: pointerOf(makeDocumentSpec({ intent: 'create_document' }), doc('text')) as never,
      metadata: { createdDocument: doc('text') },
    },
    {
      name: 'explainable',
      state: {},
      createdDocument: doc('explainable'),
      expected: pointerOf(EXPLAINABLE_SPEC, doc('explainable')) as never,
      metadata: { createdDocument: doc('explainable') },
    },
    {
      name: 'pdf',
      state: { createdPdfSpec: pdfSpec },
      createdDocument: doc('pdf', 'a.pdf'),
      expected: pointerOf(PDF_SPEC, pdfResult) as never,
      metadata: { createdDocument: doc('pdf', 'a.pdf'), pdfSpec },
    },
    {
      name: 'board',
      state: { createdBoard: board },
      expected: pointerOf(BOARD_SPEC, board as never) as never,
      metadata: {},
    },
  ];

  it.each(cases)('$name', async ({ state, createdDocument, expected, metadata }) => {
    await persistAssistantResponse({
      threadId: 'thread-1',
      userId: 'user-1',
      fullText: 'Erledigt.',
      finalState: { ...finalState, ...state },
      classifiedState: finalState,
      generatedImage: null,
      sharepicVariants: [],
      ...(createdDocument && { createdDocument }),
      isNewThread: false,
      lastUserMessage: { role: 'user', content: 'x' },
      processedMeta: [],
      requestId: 'r1',
      pendingMessageId: 'pending-1',
    });

    expect(setThreadToolContext).toHaveBeenCalledWith('thread-1', expected);
    expect(finalizeAssistantMessage.mock.calls[0]![2]).toMatchObject(metadata);
  });
});

describe('persistAssistantResponse — team chat notification', () => {
  const turn = (extra: Record<string, unknown>) =>
    persistAssistantResponse({
      threadId: 'thread-1',
      userId: 'user-1',
      fullText: 'Die Antwort.',
      finalState,
      classifiedState: finalState,
      generatedImage: null,
      sharepicVariants: [],
      isNewThread: false,
      lastUserMessage: { role: 'user', content: 'x' },
      processedMeta: [],
      requestId: 'r1',
      pendingMessageId: 'pending-1',
      ...extra,
    });

  beforeEach(() => notifyTeamChatTurn.mockClear());

  it('notifies once a human message was written this turn', async () => {
    await turn({ userMessageId: 'um-1' });
    expect(notifyTeamChatTurn).toHaveBeenCalledWith({ threadId: 'thread-1', senderId: 'user-1' });
  });

  it('stays silent when no user message was written (regenerate)', async () => {
    await turn({});
    expect(notifyTeamChatTurn).not.toHaveBeenCalled();
  });

  it('does not notify from the resume path', async () => {
    await persistResumedResponse(base);
    expect(notifyTeamChatTurn).not.toHaveBeenCalled();
  });
});

/**
 * A crawled page travels with its full text under `fullContent`.
 * `metadata.searchResults` dropped it before the write; the tool call built
 * from the same results kept it, so the row still carried every crawled page
 * in full — and the next turn read all of it back.
 */
describe('persisted search results carry no crawl payload', () => {
  const crawled = {
    source: 'web',
    title: 'Radverkehr in Köln',
    content: 'Auszug',
    url: 'https://example.org/rad',
    fullContent: 'x'.repeat(5_000),
  };
  const webState = {
    ...finalState,
    intent: 'web',
    searchResults: [crawled],
  } as unknown as typeof finalState;

  type StoredMetadata = { toolCalls?: { result: { results: { content: string }[] } }[] };

  it('drops it from the tool call of a fresh turn', async () => {
    await persistAssistantResponse({
      threadId: 'thread-1',
      userId: 'user-1',
      fullText: 'Die Antwort.',
      finalState: webState,
      classifiedState: webState,
      generatedImage: null,
      sharepicVariants: [],
      isNewThread: false,
      lastUserMessage: { role: 'user', content: 'x' },
      processedMeta: [],
      requestId: 'r1',
      pendingMessageId: 'pending-1',
    });

    const metadata = finalizeAssistantMessage.mock.calls[0]![2] as StoredMetadata;
    // The card still gets its results — only the transient copy is gone.
    expect(metadata.toolCalls?.[0]?.result.results[0]?.content).toBe('Auszug');
    expect(JSON.stringify(metadata)).not.toContain('fullContent');
  });

  it('drops it from the tool call of a resumed turn', async () => {
    await persistResumedResponse({
      ...base,
      finalState: webState,
      classifiedState: webState,
      pendingMessageId: 'pending-1',
    });

    const metadata = finalizeAssistantMessage.mock.calls[0]![2] as StoredMetadata;
    expect(metadata.toolCalls?.[0]?.result.results[0]?.content).toBe('Auszug');
    expect(JSON.stringify(metadata)).not.toContain('fullContent');
  });
});

/**
 * Once the message row is written, the turn is saved. Bumping the thread's
 * timestamp afterwards is bookkeeping: when it failed, the whole persist
 * reported `ok: false` — the client warned about a lost turn that was there
 * on reload — and the turn's attachments were never stored.
 */
describe('a failed timestamp bump does not report a saved turn as lost', () => {
  const attachment = {
    name: 'notiz.txt',
    mimeType: 'text/plain',
    sizeBytes: 12,
    isImage: false,
    extractedText: 'kurzer Text',
  };

  it('keeps ok:true and stores the attachments of a fresh turn', async () => {
    touchThread.mockRejectedValueOnce(new Error('connection reset'));

    const outcome = await persistAssistantResponse({
      threadId: 'thread-1',
      userId: 'user-1',
      fullText: 'Die Antwort.',
      finalState,
      classifiedState: finalState,
      generatedImage: null,
      sharepicVariants: [],
      isNewThread: false,
      lastUserMessage: { role: 'user', content: 'x' },
      processedMeta: [attachment] as never,
      requestId: 'r1',
      pendingMessageId: 'pending-1',
      userMessageId: 'um-1',
    });

    expect(outcome).toEqual({ ok: true, messageId: 'pending-1' });
    expect(saveThreadAttachment).toHaveBeenCalledTimes(1);
  });

  it('keeps ok:true and stores the attachments of a resumed turn', async () => {
    touchThread.mockRejectedValueOnce(new Error('connection reset'));

    const outcome = await persistResumedResponse({
      ...base,
      userId: 'user-1',
      processedMeta: [attachment] as never,
      pendingMessageId: 'pending-1',
      userMessageId: 'um-1',
    });

    expect(outcome).toEqual({ ok: true });
    expect(saveThreadAttachment).toHaveBeenCalledTimes(1);
  });
});
