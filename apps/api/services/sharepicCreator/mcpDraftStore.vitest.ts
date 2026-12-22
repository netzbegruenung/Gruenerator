import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('../../utils/redis/client.js', () => ({
  default: {
    get: async (k: string) => store.get(k) ?? null,
    set: async (k: string, v: string) => void store.set(k, v),
    del: async (k: string) => void store.delete(k),
  },
}));

const { loadMcpFreehandDraft, loadMcpSharepicDraft, storeMcpFreehandDraft, storeMcpSharepicDraft } =
  await import('./mcpDraftStore.js');

const spec = {
  locale: 'de-DE',
  slides: [
    {
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      logo: true,
      items: [{ type: 'headline', lines: ['Klima'] }],
    },
  ],
};

describe('mcpDraftStore', () => {
  beforeEach(() => store.clear());

  it('keeps a draft per person for a day and finds it by ref', async () => {
    const draft = { spec, attributions: [null], brief: 'Klima' };
    const ref = await storeMcpSharepicDraft('u1', draft as never);
    expect(ref).toMatch(/^sharepic-draft:[\w-]{12}$/);
    const loaded = await loadMcpSharepicDraft('u1', ref);
    expect(loaded?.brief).toBe('Klima');
    expect(await loadMcpSharepicDraft('u2', ref)).toBeNull();
    expect(await loadMcpSharepicDraft('u1', 'sharepic-draft:nope')).toBeNull();
    expect(await loadMcpSharepicDraft('u1', ref.replace('sharepic-draft:', ''))).toBeNull();
  });

  it('keeps a free draft apart from the spec drafts', async () => {
    const draft = {
      auftrag: 'Karte',
      vorgaben: { texte: [['Frohes Fest']], motiv: 'Dorf' },
      locale: 'de-AT' as const,
      groesse: '1:1' as const,
      slides: [{ html: '<p>Frohes Fest</p>', css: '', photos: { 'foto:1': 'a.jpg' } }],
      images: ['QUJD'],
    };
    const ref = await storeMcpFreehandDraft('u1', draft);
    expect(await loadMcpFreehandDraft('u1', ref)).toEqual(draft);
    expect(await loadMcpFreehandDraft('u2', ref)).toBeNull();
    expect(await loadMcpSharepicDraft('u1', ref)).toBeNull();
  });
});
