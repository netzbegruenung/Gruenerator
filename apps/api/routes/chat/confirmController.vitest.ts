import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type PendingAction } from '../../agents/langgraph/ChatGraph/types.js';

const repo = vi.hoisted(() => ({
  shareTextFormWithGroup: vi.fn(),
}));
vi.mock('../../services/user/textFormRepository.js', () => repo);
vi.mock('./services/pendingActionStore.js', () => ({ pendingActionStore: {} }));
vi.mock('./services/threadPersistenceService.js', () => ({}));
const pg = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: () => pg }));
const docContent = vi.hoisted(() => ({ replaceDocumentHtml: vi.fn() }));
vi.mock('../../services/docs/docContentService.js', () => docContent);

const deckEdit = vi.hoisted(() => ({ applyPlannedCanvasDeckOperations: vi.fn() }));
vi.mock('../../services/presentations/canvasDeckEdit.js', () => deckEdit);

const { executeAction, antragsgruenSiteCreatedMessage } = await import('./confirmController.js');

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

  beforeEach(() => {
    vi.clearAllMocks();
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
    });
    expect(result.url).toBe('/document/p1');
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

const boards = vi.hoisted(() => ({ addRowsToBoard: vi.fn() }));
vi.mock('../../services/boards/BoardService.js', () => boards);
const assignments = vi.hoisted(() => ({ recordAssignment: vi.fn() }));
vi.mock('../../services/boards/cardAssignmentNotifications.js', () => assignments);

describe('modify_board', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // hasWriteAccess: die Person besitzt das Board.
    pg.query.mockResolvedValue([{ created_by: 'u1', permissions: null }]);
  });

  const boardAction = (rows: Array<Record<string, unknown>>): PendingAction => ({
    ...action,
    title: 'Karte hinzufügen',
    type: 'modify_board',
    payload: { boardId: 'b1', rows, responseText: '' },
  });

  it('meldet eine im Chat aufgelöste Person nach dem Anlegen wie das Web', async () => {
    const anna = { id: '11111111-1111-4111-8111-111111111111', name: 'Anna', avatarRobotId: 2 };
    await executeAction(boardAction([{ id: 'row-1', title: 'Flyer', assignee: anna }]));

    expect(boards.addRowsToBoard).toHaveBeenCalledWith(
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
});

/**
 * Nach dem Klick läuft kein Modell-Turn mehr — der Text ist alles, was die
 * Person über ihre neue Seite erfährt. Er muss sagen, wohin die Zugangsdaten
 * gehen, von wem sie kommen und was als Nächstes zu tun ist.
 */
describe('antragsgruenSiteCreatedMessage', () => {
  const site = {
    url: 'https://kv-test.antragsgruen.de/kv-test',
    inviteeEmail: 'anna@example.org',
    adminEmailHandedOver: true,
    agendaSet: null,
  };

  it('nennt Adresse, Absender und die nächsten Schritte', () => {
    const text = antragsgruenSiteCreatedMessage('KMV Test', site);
    expect(text).toContain('anna@example.org');
    expect(text).toContain('von Antragsgrün, nicht vom Grünerator');
    expect(text).toContain(site.url);
    expect(text).toContain('Wartungsmodus aktiv');
    expect(text).toContain('Spam');
  });

  it('meldet eine nicht gesetzte Tagesordnung und Admin-Adresse', () => {
    const text = antragsgruenSiteCreatedMessage('KMV Test', {
      ...site,
      adminEmailHandedOver: false,
      agendaSet: false,
    });
    expect(text).toContain('Tagesordnung konnte nicht gesetzt werden');
    expect(text).toContain('Admin-E-Mail-Adresse der Veranstaltung');
  });
});
