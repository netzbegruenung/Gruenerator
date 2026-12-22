import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
let failing = '';
vi.mock('../../utils/redis/client.js', () => ({
  default: {
    get: async (k: string) => store.get(k) ?? null,
    set: async (k: string, v: string) => {
      if (failing && k.startsWith(failing)) throw new Error('redis down');
      store.set(k, v);
    },
    del: async (k: string) => void store.delete(k),
  },
}));

const {
  loadMcpFreehandDraft,
  loadMcpSharepicDraft,
  loadSavedSlides,
  storeMcpFreehandDraft,
  storeMcpSharepicDraft,
  storeSavedSlides,
} = await import('./mcpDraftStore.js');
const { loadFreehandImage } = await import('./freehand/imageStore.js');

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
  beforeEach(() => {
    store.clear();
    failing = '';
  });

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

  const free = {
    auftrag: 'Karte',
    vorgaben: { texte: [['Frohes Fest']], motiv: 'Dorf' },
    locale: 'de-AT' as const,
    groesse: '1:1' as const,
    slides: [{ html: '<p>Frohes Fest</p>', css: '', photos: { 'foto:1': 'a.jpg' } }],
  };

  it('keeps a free draft apart from the spec drafts, its pictures under their own ids', async () => {
    const ref = (await storeMcpFreehandDraft('u1', { ...free, images: [Buffer.from('ABC')] }))!;
    const loaded = (await loadMcpFreehandDraft('u1', ref))!;
    expect(loaded).toEqual({ ...free, imageIds: [expect.stringMatching(/^[\w-]{32}$/)] });
    expect(await loadFreehandImage(loaded.imageIds[0]!)).toEqual(Buffer.from('ABC'));
    expect(await loadFreehandImage('x'.repeat(32))).toBeNull();
    expect(await loadMcpFreehandDraft('u2', ref)).toBeNull();
    expect(await loadMcpSharepicDraft('u1', ref)).toBeNull();
  });

  it.each(['mcp:sharepic-freehand-image:', 'mcp:sharepic-freehand:'])(
    'names no draft when %s could not be written',
    async (prefix) => {
      failing = prefix;
      expect(await storeMcpFreehandDraft('u1', { ...free, images: [Buffer.from('A')] })).toBeNull();
    }
  );

  it('remembers which slides are saved', async () => {
    const ref = 'sharepic-draft:abcdefghijkl';
    expect(await loadSavedSlides('u1', ref)).toEqual([]);
    await storeSavedSlides('u1', ref, ['t1', null]);
    expect(await loadSavedSlides('u1', ref)).toEqual(['t1', null]);
    expect(await loadSavedSlides('u2', ref)).toEqual([]);
  });
});
