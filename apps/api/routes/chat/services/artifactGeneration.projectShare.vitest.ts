/**
 * #6376: bleibt ein im Team-Chat erstelltes Ergebnis privat, trägt es den Grund —
 * und die Bestätigung im Chat sagt ihn. Die Erstellung gelingt trotzdem.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { share, createSheetDocument } = vi.hoisted(() => ({
  share: vi.fn(),
  createSheetDocument: vi.fn(async () => ({ id: 'd1', title: 'Haushalt' })),
}));
vi.mock('../../../services/groups/createInGroup.js', () => ({
  shareCreatedIntoTeamChatProject: share,
}));
vi.mock('../../../services/sheets/SheetGenerationService.js', () => ({ createSheetDocument }));

const { createSheetFromFile } = await import('./artifactGeneration.js');
const { BOARD_SPEC, makeDocumentSpec, PRESENTATION_SPEC, SHEET_SPEC } =
  await import('./artifactKinds.js');

const NOTE = 'Nur für dich sichtbar, nicht im Projekt: In diesem Projekt teilen nur Admins.';
const create = (threadId: string | null) =>
  createSheetFromFile({ structure: {} as never, userId: 'u1', threadId });

beforeEach(() => share.mockReset());

describe('Ergebnis im Team-Chat', () => {
  it('trägt den Grund, wenn das Teilen verweigert wurde', async () => {
    share.mockResolvedValue({ status: 'private', note: NOTE });
    const created = await create('t1');
    expect(created).toMatchObject({ documentId: 'd1', projectShareNote: NOTE });
    expect(SHEET_SPEC.successText(created)).toBe(
      `Tabelle **"Haushalt"** wurde erstellt.\n\n_${NOTE}_`
    );
  });

  it.each([{ status: 'no_team_chat' }, { status: 'shared', groupId: 'g1' }])(
    'sagt nichts bei %o',
    async (outcome) => {
      share.mockResolvedValue(outcome);
      const created = await create('t1');
      expect(created).not.toHaveProperty('projectShareNote');
      expect(SHEET_SPEC.successText(created)).toBe('Tabelle **"Haushalt"** wurde erstellt.');
    }
  );

  it('steht in der Bestätigung jeder Art, die ins Projekt geteilt wird', () => {
    const doc = {
      documentId: 'd1',
      title: 'X',
      subtype: 'docs',
      url: '/x',
      projectShareNote: NOTE,
    };
    expect(PRESENTATION_SPEC.successText(doc)).toContain(NOTE);
    expect(makeDocumentSpec({ intent: 'create_document' }).successText(doc)).toContain(NOTE);
    expect(
      BOARD_SPEC.successText({
        boardId: 'b1',
        title: 'X',
        boardGeneratedStructure: null,
        columnNames: [],
        cardCount: 0,
        projectShareNote: NOTE,
      })
    ).toContain(NOTE);
  });
});
