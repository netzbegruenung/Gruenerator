/**
 * The service rules against an in-memory store: dedup, the caps, ownership,
 * and that a failing vector mirror never loses the Postgres row.
 */
import { describe, expect, it, vi } from 'vitest';

import { MEMORY_PROJECT_MAX_ENTRIES } from '@gruenerator/contracts';

import {
  createMemoryService,
  MAX_MEMORIES_PER_USER,
  MAX_TOTAL_CHARS,
  MemoryRejectedError,
} from './memoryService.js';
import { normalizeMemoryText, type MemoryDb, type MemoryVectors } from './memoryStore.js';

import type { UserMemoryRow } from '../../database/schema/index.js';

function fakeDb(seed: UserMemoryRow[] = []): MemoryDb & { rows: UserMemoryRow[] } {
  const rows = [...seed];
  let n = rows.length;
  return {
    rows,
    async list(userId) {
      return rows.filter((r) => r.user_id === userId);
    },
    async listScope(userId, scope) {
      return rows.filter((r) => r.user_id === userId && r.group_id === scope);
    },
    async findByText(userId, normalized, scope) {
      return (
        rows.find(
          (r) =>
            r.user_id === userId &&
            r.group_id === scope &&
            normalizeMemoryText(r.text) === normalized
        ) ?? null
      );
    },
    async insert(row) {
      const inserted: UserMemoryRow = {
        id: `m${++n}`,
        user_id: row.userId,
        kind: row.kind,
        text: row.text,
        source: row.source,
        thread_id: row.threadId,
        group_id: row.groupId,
        created_at: new Date(),
        updated_at: new Date(),
      };
      rows.push(inserted);
      return inserted;
    },
    async update(userId, id, text, source) {
      const r = rows.find((x) => x.id === id && x.user_id === userId);
      if (!r) return null;
      r.text = text;
      r.source = source;
      return r;
    },
    async replaceAuto(userId, id, text, scope) {
      const r = rows.find(
        (x) => x.id === id && x.user_id === userId && x.source === 'auto' && x.group_id === scope
      );
      if (!r) return null;
      r.text = text;
      return r;
    },
    async remove(userId, id) {
      const i = rows.findIndex((x) => x.id === id && x.user_id === userId);
      if (i < 0) return null;
      return rows.splice(i, 1)[0];
    },
    async removeAuto(userId, id) {
      const i = rows.findIndex((x) => x.id === id && x.user_id === userId && x.source === 'auto');
      if (i < 0) return null;
      return rows.splice(i, 1)[0];
    },
    async removeAll(userId) {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].user_id === userId) rows.splice(i, 1);
      return before - rows.length;
    },
    async removeForGroup(userId, groupId) {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--)
        if (rows[i].user_id === userId && rows[i].group_id === groupId) rows.splice(i, 1);
      return before - rows.length;
    },
  };
}

function fakeVectors(over: Partial<MemoryVectors> = {}): MemoryVectors {
  return {
    upsert: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    removeAll: vi.fn(async () => {}),
    removeForGroup: vi.fn(async () => {}),
    removeGroup: vi.fn(async () => {}),
    search: vi.fn(async () => []),
    ...over,
  };
}

const input = (text: string, kind: 'anweisung' | 'fakt' = 'fakt') => ({
  userId: 'u1',
  kind,
  text,
  source: 'chat' as const,
  threadId: null,
  groupId: null as string | null,
});
const inProject = (text: string, groupId = 'g1', kind: 'anweisung' | 'fakt' = 'fakt') => ({
  ...input(text, kind),
  groupId,
});

describe('memoryService.create', () => {
  it('returns the existing row for an exact duplicate (case/whitespace-insensitive)', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    const first = await svc.create(input('Schreibt für den KV Köln.'));
    const second = await svc.create(input('  schreibt   für den kv köln. '));
    expect(second.duplicate).toBe(true);
    expect(second.row.id).toBe(first.row.id);
    expect(db.rows).toHaveLength(1);
  });

  it('mirrors facts to the vector store but never instructions', async () => {
    const vectors = fakeVectors();
    const svc = createMemoryService({ db: fakeDb(), vectors });
    await svc.create(input('Immer Du-Form.', 'anweisung'));
    expect(vectors.upsert).not.toHaveBeenCalled();
    await svc.create(input('Aus Köln.', 'fakt'));
    expect(vectors.upsert).toHaveBeenCalledTimes(1);
  });

  it('keeps the row when the vector mirror fails', async () => {
    const db = fakeDb();
    const vectors = fakeVectors({
      upsert: vi.fn(async () => {
        throw new Error('qdrant down');
      }),
    });
    const svc = createMemoryService({ db, vectors });
    const { row } = await svc.create(input('Aus Köln.'));
    expect(db.rows.map((r) => r.id)).toContain(row.id);
  });

  it('rejects the 61st memory and a write past the total character cap', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    for (let i = 0; i < MAX_MEMORIES_PER_USER; i++) await svc.create(input(`Fakt ${i}.`));
    await expect(svc.create(input('Noch einer.'))).rejects.toBeInstanceOf(MemoryRejectedError);

    const db2 = fakeDb();
    const svc2 = createMemoryService({ db: db2, vectors: fakeVectors() });
    const big = 'x'.repeat(400);
    for (let i = 0; i < Math.floor(MAX_TOTAL_CHARS / 400); i++)
      await svc2.create(input(`${big.slice(0, 398)}${i.toString().padStart(2, '0')}`));
    await expect(svc2.create(input('Einer zu viel.'))).rejects.toMatchObject({ reason: 'full' });
  });

  it('rejects empty and over-long text before touching the store', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    await expect(svc.create(input('   '))).rejects.toMatchObject({ reason: 'text' });
    await expect(svc.create(input('y'.repeat(401)))).rejects.toMatchObject({ reason: 'text' });
    expect(db.rows).toHaveLength(0);
  });
});

describe('memoryService.update budget', () => {
  it('rejects an edit that would push the total past the cap, but allows shrinking or same-size edits', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    // 25 rows × 320 chars = exactly the cap. One row growing to 400 chars
    // would exceed it — legal per row, illegal in aggregate.
    const rowText = (i: number) => `${'x'.repeat(318)}${i.toString().padStart(2, '0')}`;
    const created: string[] = [];
    for (let i = 0; i < MAX_TOTAL_CHARS / 320; i++) {
      created.push((await svc.create(input(rowText(i)))).row.id);
    }
    await expect(svc.update('u1', created[0], 'y'.repeat(400), 'manual')).rejects.toMatchObject({
      reason: 'full',
    });
    // Same length passes: the row's OLD length must not be counted on top of
    // the new one. Shorter passes too.
    const sameLength = 'z'.repeat(320);
    await expect(svc.update('u1', created[0], sameLength, 'manual')).resolves.toMatchObject({
      text: sameLength,
    });
    await expect(svc.update('u1', created[0], 'kurz.', 'manual')).resolves.toMatchObject({
      text: 'kurz.',
    });
  });
});

describe('memoryService.update origin', () => {
  it('an edit makes an auto or imported memory the editor’s: REST → manual, tool → chat', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    const auto = (await svc.create({ ...input('Aus Köln.'), source: 'auto' })).row;
    const imported = (await svc.create({ ...input('Immer kurz.', 'anweisung'), source: 'import' }))
      .row;

    expect(await svc.update('u1', auto.id, 'Aus Bonn.', 'manual')).toMatchObject({
      text: 'Aus Bonn.',
      source: 'manual',
    });
    expect(await svc.update('u1', imported.id, 'Immer sehr kurz.', 'chat')).toMatchObject({
      text: 'Immer sehr kurz.',
      source: 'chat',
    });
  });
});

describe('memoryService.replaceAuto', () => {
  it('rewords an auto entry of the same person and scope and keeps it auto', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    const auto = (await svc.create({ ...input('Aus Köln.'), source: 'auto' })).row;
    expect(await svc.replaceAuto('u1', auto.id, 'Aus Bonn.', null)).toMatchObject({
      text: 'Aus Bonn.',
      source: 'auto',
    });
  });

  it('never touches a non-auto entry, another person’s or another scope’s', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    const own = (await svc.create(input('Aus Köln.'))).row;
    const auto = (await svc.create({ ...inProject('Mag Radwege.'), source: 'auto' })).row;
    const edited = (await svc.create({ ...input('Immer kurz.', 'anweisung'), source: 'auto' })).row;
    await svc.update('u1', edited.id, 'Immer kurz.', 'manual');

    expect(await svc.replaceAuto('u1', own.id, 'X', null)).toBeNull();
    expect(await svc.replaceAuto('u2', auto.id, 'X', 'g1')).toBeNull();
    expect(await svc.replaceAuto('u1', auto.id, 'X', null)).toBeNull();
    expect(await svc.replaceAuto('u1', edited.id, 'X', null)).toBeNull();
    expect(db.rows.map((r) => r.text)).toEqual(['Aus Köln.', 'Mag Radwege.', 'Immer kurz.']);
  });
});

describe('memoryService.removeAuto', () => {
  it('deletes an auto entry, but not one the person edited meanwhile or another person’s', async () => {
    const db = fakeDb();
    const vectors = fakeVectors();
    const svc = createMemoryService({ db, vectors });
    const auto = (await svc.create({ ...input('Aus Köln.'), source: 'auto' })).row;
    const edited = (await svc.create({ ...input('Mag Radwege.'), source: 'auto' })).row;
    await svc.update('u1', edited.id, 'Mag breite Radwege.', 'manual');

    expect(await svc.removeAuto('u2', auto.id)).toBeNull();
    expect(await svc.removeAuto('u1', edited.id)).toBeNull();
    expect(db.rows.map((r) => r.text)).toEqual(['Aus Köln.', 'Mag breite Radwege.']);
    expect(vectors.remove).not.toHaveBeenCalled();

    expect(await svc.removeAuto('u1', auto.id)).toMatchObject({ id: auto.id });
    expect(db.rows.map((r) => r.text)).toEqual(['Mag breite Radwege.']);
    expect(vectors.remove).toHaveBeenCalledWith(auto.id);
  });
});

describe('memoryService ownership', () => {
  it('update/remove return null for another person’s row and touch no vector', async () => {
    const db = fakeDb();
    const vectors = fakeVectors();
    const svc = createMemoryService({ db, vectors });
    const { row } = await svc.create(input('Aus Köln.'));
    expect(await svc.update('u2', row.id, 'Aus Bonn.', 'manual')).toBeNull();
    expect(await svc.remove('u2', row.id)).toBeNull();
    expect(db.rows[0].text).toBe('Aus Köln.');
    expect(vectors.remove).not.toHaveBeenCalled();
  });

  it('removeAll clears rows and asks the vector store to sweep the person', async () => {
    const db = fakeDb();
    const vectors = fakeVectors();
    const svc = createMemoryService({ db, vectors });
    await svc.create(input('A.'));
    await svc.create(input('B.', 'anweisung'));
    expect(await svc.removeAll('u1')).toBe(2);
    expect(vectors.removeAll).toHaveBeenCalledWith('u1');
  });
});

describe('memoryService project scope (Projekt-Gedächtnis)', () => {
  it('dedups per scope: the same sentence may exist generally and for a project', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    const general = await svc.create(input('Aus Köln.'));
    const project = await svc.create(inProject('Aus Köln.'));
    expect(project.duplicate).toBe(false);
    expect(project.row.id).not.toBe(general.row.id);
    expect((await svc.create(inProject('aus köln.'))).duplicate).toBe(true);
    expect(db.rows).toHaveLength(2);
  });

  it('caps each project separately from the general entries and from other projects', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    for (let i = 0; i < MEMORY_PROJECT_MAX_ENTRIES; i++) await svc.create(inProject(`Fakt ${i}.`));
    await expect(svc.create(inProject('Noch einer.'))).rejects.toMatchObject({ reason: 'full' });
    // A full project does not block the general scope or another project.
    await expect(svc.create(input('Allgemein.'))).resolves.toMatchObject({ duplicate: false });
    await expect(svc.create(inProject('Anderes Projekt.', 'g2'))).resolves.toMatchObject({
      duplicate: false,
    });
  });

  it('listApplicable: general only without a project, general plus that project inside one', async () => {
    const db = fakeDb();
    const svc = createMemoryService({ db, vectors: fakeVectors() });
    await svc.create(input('Allgemein.'));
    await svc.create(inProject('Projekt eins.', 'g1'));
    await svc.create(inProject('Projekt zwei.', 'g2'));
    expect((await svc.listApplicable('u1', null)).map((r) => r.text)).toEqual(['Allgemein.']);
    expect((await svc.listApplicable('u1', 'g1')).map((r) => r.text)).toEqual([
      'Allgemein.',
      'Projekt eins.',
    ]);
  });

  it('removeForGroup drops the person’s entries of that project and their vectors only', async () => {
    const db = fakeDb();
    const vectors = fakeVectors();
    const svc = createMemoryService({ db, vectors });
    await svc.create(input('Allgemein.'));
    await svc.create(inProject('Projekt eins.', 'g1'));
    await svc.create({ ...inProject('Fremd.', 'g1'), userId: 'u2' });
    expect(await svc.removeForGroup('u1', 'g1')).toBe(1);
    expect(db.rows.map((r) => r.text).sort()).toEqual(['Allgemein.', 'Fremd.']);
    expect(vectors.removeForGroup).toHaveBeenCalledWith('u1', 'g1');
  });

  it('removeGroupVectors swallows a vector failure', async () => {
    const vectors = fakeVectors({
      removeGroup: vi.fn(async () => {
        throw new Error('qdrant down');
      }),
    });
    const svc = createMemoryService({ db: fakeDb(), vectors });
    await expect(svc.removeGroupVectors('g1')).resolves.toBeUndefined();
  });
});
