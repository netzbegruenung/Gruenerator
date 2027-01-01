import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  checkDocumentWriteAccess: vi.fn(),
  readDocumentMarkdown: vi.fn(),
  planReplacements: vi.fn(),
  applyReplacements: vi.fn(),
  describeReplacements: vi.fn(),
  applyDocumentReplacements: vi.fn(),
  planAndQueueSheetEdit: vi.fn(),
  canvasAccessible: vi.fn(),
  planAndApplyCanvasDeckEdit: vi.fn(),
  planAndApplyPresentationEdit: vi.fn(),
}));

vi.mock('../../services/docs/documentAccess.js', () => ({
  checkDocumentWriteAccess: m.checkDocumentWriteAccess,
}));
vi.mock('../../services/docs/docTextEditService.js', () => ({
  readDocumentMarkdown: m.readDocumentMarkdown,
  planReplacements: m.planReplacements,
  applyReplacements: m.applyReplacements,
  describeReplacements: m.describeReplacements,
}));
vi.mock('../../services/docs/applyDocumentReplacements.js', () => ({
  applyDocumentReplacements: m.applyDocumentReplacements,
}));
vi.mock('../chat/services/sheetEditCore.js', () => ({
  planAndQueueSheetEdit: m.planAndQueueSheetEdit,
  queuedSheetEditText: (o: { title: string }) => `queued ${o.title}`,
}));
vi.mock('../../services/canvas/canvasContext.js', () => ({
  canvasAccessible: m.canvasAccessible,
}));
vi.mock('../../services/presentations/canvasDeckEdit.js', () => ({
  planAndApplyCanvasDeckEdit: m.planAndApplyCanvasDeckEdit,
}));
vi.mock('../chat/services/presentationEditCore.js', () => ({
  planAndApplyPresentationEdit: m.planAndApplyPresentationEdit,
}));
vi.mock('../../lib/sentry.js', () => ({ Sentry: { captureException: vi.fn() } }));

const { registerEditArtifactTool } = await import('./editArtifactTool.js');

type Handler = (args: Record<string, unknown>) => Promise<{
  content: { text: string }[];
  isError?: boolean;
}>;

function handler(): Handler {
  let h: Handler | null = null;
  registerEditArtifactTool(
    { registerTool: (_n: string, _c: unknown, cb: Handler) => (h = cb) } as never,
    { userId: 'u1' }
  );
  if (!h) throw new Error('not registered');
  return h;
}

const ERS = [{ alt: 'a', neu: 'b' }];
const parse = (r: { content: { text: string }[] }) => JSON.parse(r.content[0]!.text);

beforeEach(() => {
  vi.resetAllMocks();
  m.checkDocumentWriteAccess.mockResolvedValue(true);
  m.readDocumentMarkdown.mockResolvedValue('a text');
  m.applyReplacements.mockReturnValue({ ok: true, text: 'b text' });
  m.describeReplacements.mockReturnValue('- vorher a nachher b');
  m.applyDocumentReplacements.mockResolvedValue({ ok: true, appliedPassages: ['b'] });
});

describe('edit_artifact document', () => {
  it('previews the plan and writes nothing', async () => {
    m.planReplacements.mockResolvedValue({ ok: true, ersetzungen: ERS });
    const r = await handler()({ kind: 'document', id: 'd1', anweisung: 'x', confirm: false });
    expect(r.isError).toBeUndefined();
    const body = parse(r);
    expect(body.needsConfirmation).toBe(true);
    expect(body.ersetzungen).toEqual(ERS);
    expect(body.aenderungen).toContain('vorher');
    expect(m.applyDocumentReplacements).not.toHaveBeenCalled();
  });

  it('writes exactly the confirmed replacements without re-planning', async () => {
    const r = await handler()({
      kind: 'document',
      id: 'd1',
      anweisung: 'x',
      confirm: true,
      ersetzungen: ERS,
    });
    expect(r.isError).toBeUndefined();
    expect(m.planReplacements).not.toHaveBeenCalled();
    expect(m.applyDocumentReplacements).toHaveBeenCalledWith('d1', 'u1', ERS);
  });

  it('takes kind "doc" from read_artifact as a document', async () => {
    m.planReplacements.mockResolvedValue({ ok: true, ersetzungen: ERS });
    const r = await handler()({ kind: 'doc', id: 'd1', anweisung: 'x', confirm: false });
    expect(parse(r).needsConfirmation).toBe(true);
    expect(m.checkDocumentWriteAccess).toHaveBeenCalledWith('d1', 'u1');
  });

  it('points to read_artifact, not the chat tool, in core messages', async () => {
    m.applyReplacements.mockReturnValue({
      ok: false,
      error: '„a" steht so nicht im Dokument. Lies es mit read_document.',
    });
    const r = await handler()({
      kind: 'doc',
      id: 'd1',
      anweisung: 'x',
      confirm: true,
      ersetzungen: ERS,
    });
    expect(r.content[0]!.text).toContain('read_artifact');
    expect(r.content[0]!.text).not.toContain('read_document');
  });

  it('refuses confirm without ersetzungen', async () => {
    const r = await handler()({ kind: 'document', id: 'd1', anweisung: 'x', confirm: true });
    expect(r.isError).toBe(true);
    expect(m.planReplacements).not.toHaveBeenCalled();
    expect(m.applyDocumentReplacements).not.toHaveBeenCalled();
  });

  it('refuses empty alt', async () => {
    const r = await handler()({
      kind: 'document',
      id: 'd1',
      anweisung: 'x',
      confirm: true,
      ersetzungen: [{ alt: '', neu: 'b' }],
    });
    expect(r.isError).toBe(true);
    expect(m.applyDocumentReplacements).not.toHaveBeenCalled();
  });

  it('reports a stale document and does not write', async () => {
    m.applyReplacements.mockReturnValue({ ok: false, error: 'Stelle nicht gefunden.' });
    const r = await handler()({
      kind: 'document',
      id: 'd1',
      anweisung: 'x',
      confirm: true,
      ersetzungen: ERS,
    });
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toContain('neu');
    expect(m.applyDocumentReplacements).not.toHaveBeenCalled();
  });

  it('refuses without write access', async () => {
    m.checkDocumentWriteAccess.mockResolvedValue(false);
    const r = await handler()({
      kind: 'document',
      id: 'd1',
      anweisung: 'x',
      confirm: true,
      ersetzungen: ERS,
    });
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toContain('Bearbeitungsrechte');
    expect(m.readDocumentMarkdown).not.toHaveBeenCalled();
    expect(m.applyDocumentReplacements).not.toHaveBeenCalled();
  });
});

describe('edit_artifact sheet', () => {
  it('asks back on deletion, then passes destructiveAllowed on confirm', async () => {
    m.planAndQueueSheetEdit.mockResolvedValueOnce({
      status: 'needs_confirmation',
      title: 'T',
      summary: 'Zeilen löschen',
    });
    const h = handler();
    const first = await h({ kind: 'sheet', id: 's1', anweisung: 'x', confirm: false });
    expect(parse(first).needsConfirmation).toBe(true);
    expect(m.planAndQueueSheetEdit).toHaveBeenLastCalledWith(
      expect.objectContaining({ destructiveAllowed: false })
    );

    m.planAndQueueSheetEdit.mockResolvedValueOnce({
      status: 'queued',
      title: 'T',
      summary: 's',
      live: true,
      operationCount: 1,
    });
    const second = await h({ kind: 'sheet', id: 's1', anweisung: 'x', confirm: true });
    expect(second.content[0]!.text).toBe('queued T');
    expect(m.planAndQueueSheetEdit).toHaveBeenLastCalledWith(
      expect.objectContaining({ destructiveAllowed: true, sheetId: 's1', userId: 'u1' })
    );
  });

  it('returns failures as errors', async () => {
    m.planAndQueueSheetEdit.mockResolvedValue({ status: 'failed', message: 'nö' });
    const r = await handler()({ kind: 'sheet', id: 's1', anweisung: 'x', confirm: false });
    expect(r.isError).toBe(true);
  });
});

describe('edit_artifact presentation', () => {
  const applied = { status: 'applied', title: 'Deck', summary: 'ok', applied: 1, skipped: [] };

  it('uses the canvas path when accessible', async () => {
    m.canvasAccessible.mockResolvedValue(true);
    m.planAndApplyCanvasDeckEdit.mockResolvedValue(applied);
    const r = await handler()({ kind: 'presentation', id: 'p1', anweisung: 'x', confirm: false });
    expect(r.content[0]!.text).toContain('Deck');
    expect(m.planAndApplyPresentationEdit).not.toHaveBeenCalled();
  });

  it('uses the legacy path otherwise and names skipped items', async () => {
    m.canvasAccessible.mockResolvedValue(false);
    m.planAndApplyPresentationEdit.mockResolvedValue({ ...applied, skipped: ['Folie 9.'] });
    const r = await handler()({ kind: 'presentation', id: 'p1', anweisung: 'x', confirm: true });
    expect(m.planAndApplyCanvasDeckEdit).not.toHaveBeenCalled();
    expect(m.planAndApplyPresentationEdit).toHaveBeenCalledWith(
      expect.objectContaining({ destructiveAllowed: true })
    );
    expect(r.content[0]!.text).toContain('Folie 9.');
  });

  it('asks back when slides would be deleted', async () => {
    m.canvasAccessible.mockResolvedValue(true);
    m.planAndApplyCanvasDeckEdit.mockResolvedValue({
      status: 'needs_confirmation',
      title: 'Deck',
      summary: 'Folie 2 löschen',
      operations: [],
      basePageIds: [],
    });
    const r = await handler()({ kind: 'presentation', id: 'p1', anweisung: 'x', confirm: false });
    expect(parse(r).needsConfirmation).toBe(true);
  });
});
