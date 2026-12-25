import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

const mocks = vi.hoisted(() => ({
  readDocumentMarkdown: vi.fn<(...a: unknown[]) => Promise<string>>(),
  writeDocumentMarkdown: vi.fn<(...a: unknown[]) => Promise<void>>(),
  checkDocumentWriteAccess: vi.fn<(...a: unknown[]) => Promise<boolean>>(),
  loadDocumentProse: vi.fn<(...a: unknown[]) => Promise<string | null>>(),
  planReplacements: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
}));
vi.mock('../../../services/docs/docTextEditService.js', async (orig) => ({
  ...(await orig<object>()),
  readDocumentMarkdown: mocks.readDocumentMarkdown,
  writeDocumentMarkdown: mocks.writeDocumentMarkdown,
  planReplacements: mocks.planReplacements,
}));
vi.mock('../../../services/docs/documentAccess.js', () => ({
  checkDocumentWriteAccess: mocks.checkDocumentWriteAccess,
}));
const card = vi.hoisted(() => ({ emit: vi.fn<(...a: unknown[]) => unknown>() }));
vi.mock('../services/confirmActionService.js', () => ({
  emitToolConfirmAction: (...a: unknown[]) => card.emit(...a),
  newActionId: () => 'act1',
}));
vi.mock('../../docs/docProseReader.js', () => ({ loadDocumentProse: mocks.loadDocumentProse }));

const { READ_CAP, makeEditDocumentTextTool, makeReadDocumentTool } =
  await import('./documentLoopTools.js');

const stateWith = (lastUser: string, over: Record<string, unknown> = {}) =>
  ({
    agentConfig: { userId: 'u1' },
    threadArtifacts: [
      { kind: 'document', ref: 'd-new' },
      { kind: 'document', ref: 'd-old' },
    ],
    messages: [{ role: 'user', content: lastUser }],
    ...over,
  }) as unknown as ChatGraphState;
const run = (t: unknown, input: unknown) =>
  (t as { execute: (i: unknown, o?: unknown) => Promise<Record<string, unknown>> }).execute(
    input,
    {}
  );
const edit = (state: ChatGraphState) => makeEditDocumentTextTool({ state, threadId: 't1' });
const change = { anweisung: 'Mach die Begründung stärker' };
const planned = [{ alt: 'Der Verkehr wächst.', neu: 'Er wächst stark.' }];

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  card.emit.mockReset();
  mocks.checkDocumentWriteAccess.mockResolvedValue(true);
  mocks.loadDocumentProse.mockResolvedValue('x');
  mocks.readDocumentMarkdown.mockResolvedValue('# Antrag\n\nDer Verkehr wächst.');
  mocks.planReplacements.mockResolvedValue({ ok: true, ersetzungen: planned });
});

describe('read_document', () => {
  it('reads the addressed document (docMentionIds) before the newest', async () => {
    const state = stateWith('?', { docMentionIds: ['d-old'] });
    const out = await run(makeReadDocumentTool({ state, threadId: 't1' }), {});
    expect(out.documentId).toBe('d-old');
    expect(out.inhalt).toMatch(/Antrag/);
    expect(out.gekuerzt).toBeUndefined();
  });

  it('says so when the document is longer than the read cap', async () => {
    const text = `${'Der Verkehr wächst. '.repeat(2000)}`;
    mocks.readDocumentMarkdown.mockResolvedValue(text);
    const out = await run(makeReadDocumentTool({ state: stateWith('?'), threadId: 't1' }), {});
    expect((out.inhalt as string).length).toBe(READ_CAP);
    expect(out.gekuerzt).toEqual({ gesamtZeichen: text.length, gezeigtZeichen: READ_CAP });
    expect(out.hinweis).toContain('40.000 Zeichen');
    expect(out.hinweis).toContain('20.000');
  });
});

describe('read_document — empty document', () => {
  it('reports an accessible empty document as empty, not as inaccessible', async () => {
    mocks.loadDocumentProse.mockResolvedValue(null);
    mocks.readDocumentMarkdown.mockResolvedValue('');
    const out = await run(makeReadDocumentTool({ state: stateWith('?'), threadId: 't1' }), {});
    expect(out.inhalt).toMatch(/leer/);
  });

  it('still refuses without access', async () => {
    mocks.loadDocumentProse.mockResolvedValue(null);
    mocks.checkDocumentWriteAccess.mockResolvedValue(false);
    const out = await run(makeReadDocumentTool({ state: stateWith('?'), threadId: 't1' }), {});
    expect(out.error).toMatch(/nicht zugänglich/);
  });
});

describe('edit_document_text', () => {
  it('first call only shows the change', async () => {
    const out = await run(edit(stateWith('Mach die Begründung stärker')), {
      ...change,
      confirm: false,
    });
    expect(out.needsConfirmation).toBe(true);
    expect(out.aenderungen).toMatch(/vorher: „Der Verkehr wächst\."/);
    expect(mocks.writeDocumentMarkdown).not.toHaveBeenCalled();
  });

  it('writes what the question showed after the person said ja, without planning again', async () => {
    const state = stateWith('ja', {
      lastTurnPendingEdit: {
        toolName: 'edit_document_text',
        args: { ...change, ersetzungen: planned },
      },
    });
    const out = await run(edit(state), { anweisung: 'egal', confirm: true });
    expect(mocks.planReplacements).not.toHaveBeenCalled();
    expect(out.ok).toBe(true);
    expect(mocks.writeDocumentMarkdown).toHaveBeenCalledWith(
      'd-new',
      '# Antrag\n\nEr wächst stark.',
      'u1'
    );
  });

  it('refuses confirm=true nobody agreed to', async () => {
    const out = await run(edit(stateWith('Mach es besser')), { ...change, confirm: true });
    expect(out.error).toMatch(/nicht zugestimmt/);
    expect(mocks.writeDocumentMarkdown).not.toHaveBeenCalled();
  });

  it('reports a passage the planner could not pin down', async () => {
    mocks.planReplacements.mockResolvedValue({ ok: false, error: 'x' });
    const out = await run(edit(stateWith('Kürz das')), { ...change, confirm: false });
    expect(out.error).toMatch(/nicht eindeutig finden/);
  });

  it('refuses without write access', async () => {
    mocks.checkDocumentWriteAccess.mockResolvedValue(false);
    expect((await run(edit(stateWith('ja')), { ...change, confirm: true })).error).toMatch(
      /Bearbeitungsrechte/
    );
  });
});

describe('edit_document_text — confirm card', () => {
  const sse = (renders: boolean) => ({ rendersConfirmAction: vi.fn(() => renders) });
  const withSse = (state: ChatGraphState, s: ReturnType<typeof sse>) =>
    makeEditDocumentTextTool({ state, threadId: 't1', sse: s as never });

  it('shows one card and writes nothing when the client renders edit_doc_text', async () => {
    const s = sse(true);
    const out = await run(withSse(stateWith('Mach die Begründung stärker'), s), {
      ...change,
      confirm: false,
    });
    expect(s.rendersConfirmAction).toHaveBeenCalledWith('edit_doc_text');
    expect(card.emit).toHaveBeenCalledTimes(1);
    const [, pending, metadata, cancel] = card.emit.mock.calls[0] as [
      unknown,
      { type: string; payload: unknown },
      unknown,
      string,
    ];
    expect(pending.type).toBe('edit_doc_text');
    expect(pending.payload).toEqual({ documentId: 'd-new', ersetzungen: planned });
    expect(metadata).toEqual([
      { key: 'Vorher', value: 'Der Verkehr wächst.' },
      { key: 'Nachher', value: 'Er wächst stark.' },
    ]);
    expect(cancel).toBe('Verwerfen');
    expect(out.note).toMatch(/Noch NICHT ausgeführt/);
    expect(mocks.writeDocumentMarkdown).not.toHaveBeenCalled();
  });

  it('shows the card even when the model already passes confirm=true', async () => {
    // Live 01.12.: the model asked in prose, then called with confirm=true after
    // „Ja, bitte übernehmen." — for a card client only the click may write.
    const out = await run(withSse(stateWith('Ja, bitte übernehmen.'), sse(true)), {
      ...change,
      confirm: true,
    });
    expect(card.emit).toHaveBeenCalledTimes(1);
    expect(out.needsConfirmation).toBe(true);
    expect(mocks.writeDocumentMarkdown).not.toHaveBeenCalled();
  });

  it('keeps the text two-step for a client without the card', async () => {
    const out = await run(withSse(stateWith('Mach die Begründung stärker'), sse(false)), {
      ...change,
      confirm: false,
    });
    expect(card.emit).not.toHaveBeenCalled();
    expect(out.needsConfirmation).toBe(true);
    expect(out.aenderungen).toMatch(/vorher/);
  });

  it('marks a cut Vorher/Nachher with an ellipsis', async () => {
    const long = 'x'.repeat(250);
    mocks.readDocumentMarkdown.mockResolvedValue(`# A\n\n${long}`);
    mocks.planReplacements.mockResolvedValue({
      ok: true,
      ersetzungen: [{ alt: long, neu: 'kurz' }],
    });
    await run(withSse(stateWith('x'), sse(true)), { ...change, confirm: false });
    const metadata = card.emit.mock.calls[0][2] as Array<{ key: string; value: string }>;
    expect(metadata[0].value).toBe(`${'x'.repeat(200)}…`);
    expect(metadata[1].value).toBe('kurz');
  });
});
