/**
 * Freigaben-Inventar gegen eine Fake-Drizzle-Kette: je Tabelle feste Zeilen,
 * daraus Art, Zielgruppe, Link und Sortierung. Dazu: eine ausgefallene
 * Quelle landet in `unavailable`, nicht als leere Liste.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  chatThreads,
  collaborative_documents,
  explainables,
  sharedMedia,
  userAgents,
  userSites,
  userTemplates,
  userTextForms,
} from '../../database/schema/index.js';

const rowsByTable = new Map<unknown, unknown[]>();

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => ({
    select: () => ({
      from: (table: unknown) => ({
        where: () => ({ orderBy: async () => rowsByTable.get(table) ?? [] }),
      }),
    }),
  }),
}));

const notebooks = vi.fn(async (): Promise<unknown[]> => []);
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    getUserNotebookCollectionsLight = notebooks;
  },
}));

const { listSharedContent } = await import('./shareInventory.js');

const at = (day: number) => new Date(Date.UTC(2026, 10, day));

beforeEach(() => {
  rowsByTable.clear();
  notebooks.mockReset();
  notebooks.mockResolvedValue([]);
});

describe('listSharedContent', () => {
  it('bildet jede Art mit Zielgruppe und Link ab, neueste zuerst', async () => {
    rowsByTable.set(chatThreads, [
      { id: 't1', title: 'Kita am Lindenweg', slug_suffix: 'abc123', updated_at: at(1) },
    ]);
    rowsByTable.set(collaborative_documents, [
      { id: 'd1', title: 'Antrag', share_mode: 'public', is_public: true, updated_at: at(9) },
      {
        id: 'b1',
        title: 'Whiteboard',
        share_mode: 'public',
        is_public: true,
        updated_at: at(0),
        document_subtype: 'boards',
      },
    ]);
    rowsByTable.set(explainables, [
      {
        id: 'e1',
        title: 'Erklärt',
        share_mode: 'authenticated',
        share_token: 'tok',
        updated_at: at(2),
      },
      { id: 'e2', title: 'Ohne Token', share_mode: 'public', share_token: null, updated_at: at(3) },
    ]);
    rowsByTable.set(sharedMedia, [
      { id: 'm1', title: null, file_name: 'plakat.pdf', share_token: 'mt', created_at: at(4) },
    ]);
    rowsByTable.set(userSites, [{ id: 's1', site_title: 'Jana', updated_at: at(5) }]);
    rowsByTable.set(userAgents, [
      { id: 'a1', identifier: 'u-1', title: 'Presse', is_public: true, updated_at: at(6) },
    ]);
    rowsByTable.set(userTextForms, [
      { id: 'r1', mention: 'pm', title: 'PM', is_public: false, updated_at: at(7) },
    ]);
    rowsByTable.set(userTemplates, [{ id: 'v1', title: 'Vorlage', updated_at: at(8) }]);
    notebooks.mockResolvedValue([
      {
        id: 'n1',
        name: 'Klima',
        share_mode: 'authenticated',
        is_public: false,
        slug_suffix: 'x1y2z3',
        updated_at: at(10).toISOString(),
      },
      {
        id: 'n2',
        name: 'Projekt',
        share_mode: 'groups',
        is_public: false,
        slug_suffix: null,
        updated_at: null,
      },
    ]);

    const { items, unavailable } = await listSharedContent('user-1');

    expect(unavailable).toEqual([]);
    expect(items.map((i) => i.id)).toEqual([
      'n1',
      'd1',
      'v1',
      'r1',
      'a1',
      's1',
      'm1',
      'e1',
      't1',
      'b1',
    ]);
    expect(items.find((i) => i.id === 't1')).toMatchObject({
      kind: 'chat_thread',
      audience: 'angemeldete',
      url: '/chat/geteilt/kita-am-lindenweg-abc123',
    });
    expect(items.find((i) => i.id === 'd1')).toMatchObject({ audience: 'link', url: '/office/d1' });
    expect(items.find((i) => i.id === 'b1')?.url).toBe('/boards/b1');
    expect(items.find((i) => i.id === 'e1')).toMatchObject({
      audience: 'angemeldete',
      url: '/e/tok',
    });
    expect(items.find((i) => i.id === 'm1')).toMatchObject({
      kind: 'transfer',
      ref: 'mt',
      title: 'plakat.pdf',
      url: '/share/mt',
    });
    expect(items.find((i) => i.id === 'a1')).toMatchObject({ ref: 'u-1', audience: 'oeffentlich' });
    expect(items.find((i) => i.id === 'r1')).toMatchObject({ ref: 'pm', audience: 'angemeldete' });
    expect(items.find((i) => i.id === 'n1')?.url).toMatch(/^\/notebooks\/klima-x1y2z3$/);
  });

  it('meldet eine ausgefallene Quelle statt sie leer aussehen zu lassen', async () => {
    rowsByTable.set(userAgents, [
      { id: 'a1', identifier: 'u-1', title: 'Presse', is_public: false, updated_at: at(1) },
    ]);
    notebooks.mockRejectedValue(new Error('qdrant down'));

    const { items, unavailable } = await listSharedContent('user-1');

    expect(unavailable).toEqual(['notebook']);
    expect(items.map((i) => i.id)).toEqual(['a1']);
  });
});
