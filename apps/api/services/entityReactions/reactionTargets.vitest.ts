/**
 * Wer reagieren darf, je Entitätstyp, gegen eine Fake-Datenbank:
 * ok / forbidden (kein Mitglied, Projekt, kein Board-Zugriff) / not_found.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../boards/commentAccess.js', () => ({ checkCommentAccess: vi.fn() }));
vi.mock('../boards/boardLiveSignalService.js', () => ({ bumpCardComments: vi.fn() }));

const {
  checkBoardCommentReaction,
  checkGroupCommentReaction,
  checkGroupShareReaction,
  reactionTargets,
} = await import('./reactionTargets.js');

type Deps = Parameters<typeof checkGroupShareReaction>[2];

const ID = '11111111-2222-4333-8444-555555555555';

interface Fake {
  /** Zeile der Entität; null = gibt es nicht oder Gruppe im Papierkorb. */
  entity?: Record<string, string> | null;
  /** Mitgliedschaft; null = kein Mitglied. */
  member?: { group_type: 'standard' | 'personal' } | null;
  board?: { hasAccess: boolean; createdBy: string | null };
}

function fakeDeps(f: Fake = {}) {
  const queryOne = vi.fn(async (sql: string) => {
    if (sql.includes('FROM group_memberships gm')) {
      if (f.member === null) return null;
      return {
        role: 'member',
        group_type: f.member?.group_type ?? 'standard',
        created_by: 'creator',
        is_system: false,
      };
    }
    return f.entity === undefined ? { group_id: 'g1', board_id: 'b1', card_id: 'c1' } : f.entity;
  });
  const checkCommentAccess = vi.fn(async () => ({
    hasAccess: f.board?.hasAccess ?? true,
    boardTitle: 'Board',
    createdBy: f.board ? f.board.createdBy : 'owner',
    canEdit: false,
  }));
  const bumpCardComments = vi.fn(async () => {});
  const deps = {
    postgres: { queryOne },
    isInstanceAdmin: vi.fn(async () => false),
    checkCommentAccess,
    bumpCardComments,
  } as unknown as Deps;
  return { deps, queryOne, checkCommentAccess, bumpCardComments };
}

describe.each([
  ['group_share', checkGroupShareReaction, 'FROM group_content_shares gcs'],
  ['group_comment', checkGroupCommentReaction, 'FROM group_share_comments c'],
] as const)('%s', (_type, check, fromClause) => {
  it('Mitglied → ok', async () => {
    const { deps } = fakeDeps();
    expect(await check('u1', ID, deps)).toBe('ok');
  });

  it('kein Mitglied → forbidden', async () => {
    const { deps } = fakeDeps({ member: null });
    expect(await check('u1', ID, deps)).toBe('forbidden');
  });

  it('Projekt mit Typ persönlich → ok, der Typ spielt keine Rolle', async () => {
    const { deps } = fakeDeps({ member: { group_type: 'personal' } });
    expect(await check('u1', ID, deps)).toBe('ok');
  });

  it('unbekannt oder Gruppe im Papierkorb → not_found', async () => {
    const { deps, queryOne } = fakeDeps({ entity: null });
    expect(await check('u1', ID, deps)).toBe('not_found');
    const sql = queryOne.mock.calls[0][0];
    expect(sql).toContain(fromClause);
    expect(sql).toContain('g.deleted_at IS NULL');
  });

  it('keine UUID → not_found ohne Query', async () => {
    const { deps, queryOne } = fakeDeps();
    expect(await check('u1', 'nope', deps)).toBe('not_found');
    expect(queryOne).not.toHaveBeenCalled();
  });
});

describe('board_comment', () => {
  it('Board-Zugriff → ok, geprüft am Board des Kommentars', async () => {
    const { deps, checkCommentAccess, bumpCardComments } = fakeDeps();
    const result = await checkBoardCommentReaction('u1', ID, deps);
    expect(result.access).toBe('ok');
    expect(checkCommentAccess).toHaveBeenCalledWith('b1', 'u1');
    expect(bumpCardComments).not.toHaveBeenCalled();
    result.onChanged?.();
    expect(bumpCardComments).toHaveBeenCalledWith('b1', 'c1');
  });

  it('kein Zugriff → forbidden, ohne Hook', async () => {
    const { deps } = fakeDeps({ board: { hasAccess: false, createdBy: 'owner' } });
    expect(await checkBoardCommentReaction('u1', ID, deps)).toEqual({ access: 'forbidden' });
  });

  it('Board gelöscht → not_found', async () => {
    const { deps } = fakeDeps({ board: { hasAccess: false, createdBy: null } });
    expect(await checkBoardCommentReaction('u1', ID, deps)).toEqual({ access: 'not_found' });
  });

  it('Kommentar unbekannt → not_found', async () => {
    const { deps, checkCommentAccess } = fakeDeps({ entity: null });
    expect(await checkBoardCommentReaction('u1', ID, deps)).toEqual({ access: 'not_found' });
    expect(checkCommentAccess).not.toHaveBeenCalled();
  });
});

describe('Registry', () => {
  it('Gruppen-Typen tragen keinen onChanged-Hook', async () => {
    const result = await reactionTargets.group_share('u1', 'keine-uuid', null);
    expect(result).toEqual({ access: 'not_found' });
    expect(await reactionTargets.group_comment('u1', 'keine-uuid', null)).toEqual({
      access: 'not_found',
    });
  });
});
