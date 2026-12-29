import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { type NewBoardCard } from '@gruenerator/shared/utils';

import { type PendingAction } from '../../agents/langgraph/ChatGraph/types.js';

const repo = vi.hoisted(() => ({
  shareTextFormWithGroup: vi.fn(),
}));
vi.mock('../../services/user/textFormRepository.js', () => repo);
const store = vi.hoisted(() => ({ delete: vi.fn() }));
vi.mock('./services/pendingActionStore.js', () => ({ pendingActionStore: store }));
vi.mock('./services/threadPersistenceService.js', () => ({}));
const pg = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: () => pg }));
// Nobody here has a Website role; `documentSiteAccess.db.vitest.ts` covers it.
vi.mock('../../services/sites/documentSiteRole.js', () => ({
  siteRoleForDocument: async () => null,
}));
const docContent = vi.hoisted(() => ({
  replaceDocumentHtml: vi.fn(),
  getDocumentHtml: vi.fn(),
}));
vi.mock('../../services/docs/docContentService.js', () => docContent);

const textEdit = vi.hoisted(() => ({
  readDocumentMarkdown: vi.fn(),
  writeDocumentMarkdown: vi.fn(),
}));
vi.mock('../../services/docs/docTextEditService.js', async (orig) => ({
  ...(await orig<object>()),
  ...textEdit,
}));

const deckEdit = vi.hoisted(() => ({ applyPlannedCanvasDeckOperations: vi.fn() }));
vi.mock('../../services/presentations/canvasDeckEdit.js', () => deckEdit);

const { executeAction } = await import('./confirmController.js');

const action: PendingAction = {
  actionId: 'a1',
  threadId: 't1',
  userId: 'u1',
  title: 'Rezept teilen',
  preview: '',
  createdAt: 0,
  type: 'share_text_form',
  payload: { mention: 'einladung', title: 'Einladung', groupId: 'g1', groupName: 'OV Mitte' },
};

// Die Hochstufung von `private` auf `groups` sitzt in `shareTextFormWithGroup`
// (#3803) — hier bleibt nur, wie die Aktion dessen Ergebnis deutet.
describe('share_text_form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shares through the repository and links the project', async () => {
    repo.shareTextFormWithGroup.mockResolvedValue([{ groupId: 'g1' }]);

    const result = await executeAction(action);

    expect(repo.shareTextFormWithGroup).toHaveBeenCalledWith('u1', 'einladung', 'g1');
    expect(result.url).toBe('/gruppen/g1');
  });

  it('refuses a recipe that is missing or not shareable', async () => {
    repo.shareTextFormWithGroup.mockResolvedValue(null);

    await expect(executeAction(action)).rejects.toThrow('Rezept nicht gefunden');
  });

  it('refuses when the caller is not a member of the project', async () => {
    repo.shareTextFormWithGroup.mockResolvedValue([]);

    await expect(executeAction(action)).rejects.toThrow('nicht Mitglied');
  });
});

// modify_doc schreibt BlockNote-HTML. Ein Deck, eine Tabelle oder ein Board
// hat ein eigenes Modell; ein @doc-Pick auf eine Präsentation (#4895) darf es
// nicht mit Text überschreiben und „aktualisiert" melden.
describe('modify_doc', () => {
  const modify: PendingAction = {
    actionId: 'a2',
    threadId: 't1',
    userId: 'u1',
    title: 'Dokument aktualisieren',
    preview: '',
    createdAt: 0,
    type: 'modify_doc',
    payload: { docId: 'p1', newContent: '<p>Neu</p>' },
  };

  // The real writer, so that the tests see what reaches the document.
  beforeEach(async () => {
    vi.clearAllMocks();
    docContent.getDocumentHtml.mockResolvedValue({ html: '', source: 'none', live: true });
    const { writeDocumentMarkdown } = await vi.importActual<
      typeof import('../../services/docs/docTextEditService.js')
    >('../../services/docs/docTextEditService.js');
    textEdit.writeDocumentMarkdown.mockImplementation(writeDocumentMarkdown);
  });

  afterAll(() => {
    textEdit.writeDocumentMarkdown.mockReset();
  });

  it('refuses to overwrite a presentation with text', async () => {
    pg.query.mockResolvedValue([
      { created_by: 'u1', permissions: null, document_subtype: 'presentations' },
    ]);

    await expect(executeAction(modify)).rejects.toThrow('Präsentationen');
    expect(docContent.replaceDocumentHtml).not.toHaveBeenCalled();
  });

  it('writes a text document', async () => {
    pg.query.mockResolvedValue([{ created_by: 'u1', permissions: null, document_subtype: 'docs' }]);
    docContent.replaceDocumentHtml.mockResolvedValue({ html: '<p>Neu</p>', live: true });

    const result = await executeAction(modify);

    expect(docContent.replaceDocumentHtml).toHaveBeenCalledWith('p1', '<p>Neu</p>', {
      userId: 'u1',
      baseHtml: '',
    });
    expect(result.url).toBe('/document/p1');
  });

  it('keeps image credits and quote sources in a confirmed rewrite', async () => {
    pg.query.mockResolvedValue([{ created_by: 'u1', permissions: null, document_subtype: 'docs' }]);
    docContent.getDocumentHtml.mockResolvedValue({
      html: '<figure data-credit="Foto: A. Berg" data-wide="true"><img src="/uploads/a.png" alt="A"></figure>',
      source: 'yjs',
      live: true,
    });
    docContent.replaceDocumentHtml.mockResolvedValue({ html: '<p>Neu</p>', live: true });

    await executeAction({
      ...modify,
      payload: {
        docId: 'p1',
        newContent: 'Neu\n\n![A](/uploads/a.png "Am Fluss")\n\n> Zitat\n>\n> — Jo Kern',
      },
    } as PendingAction);

    const written = docContent.replaceDocumentHtml.mock.calls[0]?.[1] as string;
    expect(written).toContain('<figure data-credit="Foto: A. Berg" data-wide="true">');
    expect(written).toContain('title="Am Fluss"');
    expect(written).toContain('<footer>Jo Kern</footer>');
  });

  it('leaves a dash line of the old quote as text in a confirmed rewrite', async () => {
    pg.query.mockResolvedValue([{ created_by: 'u1', permissions: null, document_subtype: 'docs' }]);
    docContent.getDocumentHtml.mockResolvedValue({
      html: '<blockquote><p>Erstens.<br>— Zweitens.</p></blockquote>',
      source: 'yjs',
      live: true,
    });
    docContent.replaceDocumentHtml.mockResolvedValue({ html: '<p>Neu</p>', live: true });

    await executeAction({
      ...modify,
      payload: { docId: 'p1', newContent: 'Neu\n\n> Erstens.\n> — Zweitens.' },
    } as PendingAction);

    const written = docContent.replaceDocumentHtml.mock.calls[0]?.[1] as string;
    expect(written).not.toContain('<footer>');
    expect(written).toContain('— Zweitens.');
  });

  it('writes nothing when the old document cannot be read', async () => {
    pg.query.mockResolvedValue([{ created_by: 'u1', permissions: null, document_subtype: 'docs' }]);
    docContent.getDocumentHtml.mockRejectedValue(new Error('db down'));

    await expect(executeAction(modify)).rejects.toThrow('db down');
    expect(docContent.replaceDocumentHtml).not.toHaveBeenCalled();
  });
});

describe('apply_canvas_deck_edit', () => {
  const deckAction: PendingAction = {
    actionId: 'a3',
    threadId: 't1',
    userId: 'u1',
    title: 'Folien löschen',
    preview: '',
    createdAt: 0,
    type: 'apply_canvas_deck_edit',
    payload: {
      canvasId: 'c1',
      title: 'Klimaplan',
      summary: 'Folie 2 gelöscht',
      operations: [{ kind: 'remove-slide', slide: 2 }],
      basePageIds: ['p1', 'p2'],
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applies the stored operations for the confirming user and links the canvas', async () => {
    deckEdit.applyPlannedCanvasDeckOperations.mockResolvedValue({
      status: 'applied',
      title: 'Klimaplan',
      summary: 'Folie 2 gelöscht',
      skipped: [],
    });
    const result = await executeAction(deckAction);
    expect(deckEdit.applyPlannedCanvasDeckOperations).toHaveBeenCalledWith({
      canvasId: 'c1',
      userId: 'u1',
      operations: [{ kind: 'remove-slide', slide: 2 }],
      basePageIds: ['p1', 'p2'],
    });
    expect(result.url).toBe('/studio/canvas/c1');
  });

  it('passes the curated refusal when the deck changed meanwhile', async () => {
    deckEdit.applyPlannedCanvasDeckOperations.mockResolvedValue({
      status: 'stale',
      message:
        'Die Präsentation wurde inzwischen geändert — bitte stoß die Änderung noch einmal an.',
    });
    await expect(executeAction(deckAction)).rejects.toThrow('inzwischen geändert');
  });

  it('refuses without write access', async () => {
    deckEdit.applyPlannedCanvasDeckOperations.mockResolvedValue({
      status: 'failed',
      message: 'Du hast keine Bearbeitungsrechte für diese Präsentation.',
    });
    await expect(executeAction(deckAction)).rejects.toThrow('keine Bearbeitungsrechte');
  });
});

const boards = vi.hoisted(() => ({ addBoardCards: vi.fn() }));
vi.mock('../../services/boards/boardLiveWrites.js', () => boards);
const assignments = vi.hoisted(() => ({ recordAssignment: vi.fn() }));
vi.mock('../../services/boards/cardAssignmentNotifications.js', () => assignments);

describe('modify_board', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // hasWriteAccess: die Person besitzt das Board.
    pg.query.mockResolvedValue([{ created_by: 'u1', permissions: null }]);
  });

  const boardAction = (rows: NewBoardCard[]): PendingAction => ({
    ...action,
    title: 'Karte hinzufügen',
    type: 'modify_board',
    payload: { boardId: 'b1', rows, responseText: '' },
  });

  it('meldet eine im Chat aufgelöste Person nach dem Anlegen wie das Web', async () => {
    const anna = { id: '11111111-1111-4111-8111-111111111111', name: 'Anna', avatarRobotId: 2 };
    await executeAction(boardAction([{ id: 'row-1', title: 'Flyer', assignee: anna }]));

    expect(boards.addBoardCards).toHaveBeenCalledWith(
      'b1',
      [{ id: 'row-1', title: 'Flyer', assignee: anna }],
      'u1'
    );
    expect(assignments.recordAssignment).toHaveBeenCalledWith({
      boardId: 'b1',
      cardId: 'row-1',
      userId: 'u1',
      names: ['Anna'],
      addedAssigneeIds: [anna.id],
      cardTitle: 'Flyer',
    });
  });

  it('ein Name als Text (Board-Generierung) löst keine Benachrichtigung aus', async () => {
    await executeAction(boardAction([{ title: 'Flyer', assignee: 'Mia' }]));
    expect(assignments.recordAssignment).not.toHaveBeenCalled();
  });

  it('a failed live write rejects, so the route releases the claim and the card stays confirmable', async () => {
    boards.addBoardCards.mockRejectedValue(
      new Error('internal POST /internal/board/b1/rows failed')
    );
    await expect(executeAction(boardAction([{ title: 'Flyer' }]))).rejects.toThrow();
    expect(assignments.recordAssignment).not.toHaveBeenCalled();
  });

  it('refuses a malformed stored card and writes nothing', async () => {
    const bad = [{ title: 42 }] as unknown as NewBoardCard[];
    await expect(executeAction(boardAction(bad))).rejects.toThrow('ungültig');
    expect(boards.addBoardCards).not.toHaveBeenCalled();
  });
});

describe('edit_doc_text', () => {
  const edit: PendingAction = {
    actionId: 'a3',
    threadId: 't1',
    userId: 'u1',
    title: 'Dokument ändern',
    preview: '',
    createdAt: 0,
    type: 'edit_doc_text',
    payload: { documentId: 'd1', ersetzungen: [{ alt: 'Der Verkehr wächst.', neu: 'Er wächst.' }] },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    pg.query.mockResolvedValue([{ created_by: 'u1', permissions: null, document_subtype: 'docs' }]);
    textEdit.readDocumentMarkdown.mockResolvedValue('# A\n\nDer Verkehr wächst.');
  });

  it('writes the stored replacements once and reports the new passages', async () => {
    const result = await executeAction(edit);

    expect(textEdit.writeDocumentMarkdown).toHaveBeenCalledTimes(1);
    expect(textEdit.writeDocumentMarkdown).toHaveBeenCalledWith('d1', '# A\n\nEr wächst.', 'u1');
    expect(result.appliedPassages).toEqual(['Er wächst.']);
  });

  it('refuses without write access and writes nothing', async () => {
    pg.query.mockResolvedValue([
      { created_by: 'other', permissions: null, document_subtype: 'docs' },
    ]);

    await expect(executeAction(edit)).rejects.toThrow('Keine Berechtigung');
    expect(textEdit.writeDocumentMarkdown).not.toHaveBeenCalled();
  });

  it('refuses when the passage is gone', async () => {
    textEdit.readDocumentMarkdown.mockResolvedValue('Ganz anderer Text');

    await expect(executeAction(edit)).rejects.toThrow('bitte die Änderung neu anfordern');
    expect(textEdit.writeDocumentMarkdown).not.toHaveBeenCalled();
    expect(store.delete).toHaveBeenCalledWith('t1', 'a3');
  });
});
