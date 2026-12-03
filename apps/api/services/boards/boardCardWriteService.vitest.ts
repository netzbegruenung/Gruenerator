import { boardAssigneeUserIds } from '@gruenerator/shared/utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

const dbQuery = vi.fn<(...a: unknown[]) => Promise<unknown[]>>();
let doc: Y.Doc;

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: (...a: unknown[]) => dbQuery(...a) }),
}));
vi.mock('./BoardService.js', () => ({
  FIELD_IDS: {
    TITLE: 'field-title',
    STATUS: 'field-status',
    DESCRIPTION: 'field-description',
    ASSIGNEE: 'field-assignee',
    DUE_DATE: 'field-due',
  },
  loadBoardYjsDoc: () => Promise.resolve(doc),
  resolveStatusId: () => null,
}));

const { updateCard } = await import('./boardCardWriteService.js');

/**
 * Ein Board mit einer Karte, deren Zuständigkeitszelle `assignee` trägt. `json`
 * ist die Form, die das Web schreibt (`useBoardState`), `ymap` die, die der
 * Server bis #6274 anhängte — beide liegen in bestehenden Boards.
 */
function boardWith(assignee: string, shape: 'json' | 'ymap' = 'json'): Y.Doc {
  const d = new Y.Doc();
  const rows = d.getArray<unknown>('rows');
  const cells = { 'field-title': 'Plakate', 'field-assignee': assignee };
  if (shape === 'json') {
    rows.push([{ id: 'r0', cells: { 'field-title': 'Davor' } }]);
    rows.push([{ id: 'r1', cells, createdBy: 'u1', createdAt: '2026-12-01' }]);
    rows.push([{ id: 'r2', cells: { 'field-title': 'Danach' } }]);
  } else {
    const row = new Y.Map<unknown>();
    row.set('id', 'r1');
    const yCells = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(cells)) yCells.set(k, v);
    row.set('cells', yCells);
    rows.push([row]);
  }
  return d;
}

/** Die Zeilen, wie sie persistiert wurden — aus dem geschriebenen Update gelesen. */
async function persistedRows(): Promise<Array<{ id: string; cells: Record<string, unknown> }>> {
  const write = dbQuery.mock.calls.find((c) => String(c[0]).includes('yjs_document_updates'));
  const { gunzipSync } = await import('zlib');
  const restored = new Y.Doc();
  Y.applyUpdate(restored, gunzipSync((write?.[1] as unknown[])[1] as Buffer));
  return restored.getArray('rows').toJSON() as Array<{
    id: string;
    cells: Record<string, unknown>;
  }>;
}

async function persistedAssigneeCell(): Promise<string> {
  const row = (await persistedRows()).find((r) => r.id === 'r1');
  return row?.cells['field-assignee'] as string;
}

const anna = { id: '11111111-1111-4111-8111-111111111111', name: 'Anna', avatarRobotId: 2 };

describe('updateCard — Zuständige', () => {
  beforeEach(() => {
    dbQuery.mockReset();
    dbQuery.mockResolvedValue([]);
  });

  it('schreibt die Person als JSON mit Profil-Id und meldet sie als neu', async () => {
    doc = boardWith('');
    const out = await updateCard('b1', 'r1', { assignees: { mode: 'add', person: anna } });
    expect(out.applied).toEqual(['Zuständig']);
    expect(out.addedAssigneeIds).toEqual([anna.id]);
    expect(out.assigneeNames).toEqual(['Anna']);
    expect(out.cardTitle).toBe('Plakate');
    expect(boardAssigneeUserIds(await persistedAssigneeCell())).toEqual([anna.id]);
  });

  it('ein nackter Alt-Name bleibt beim Hinzufügen erhalten, neu ist nur die Person', async () => {
    doc = boardWith('Mia');
    const out = await updateCard('b1', 'r1', { assignees: { mode: 'add', person: anna } });
    expect(out.addedAssigneeIds).toEqual([anna.id]);
    expect(out.assigneeNames).toEqual(['Mia', 'Anna']);
  });

  it('wer schon zuständig ist, ändert nichts und meldet niemanden', async () => {
    doc = boardWith(JSON.stringify([anna]));
    const out = await updateCard('b1', 'r1', { assignees: { mode: 'add', person: anna } });
    expect(out.applied).toEqual([]);
    expect(out.addedAssigneeIds).toEqual([]);
  });
});

// #6274: das Web legt Karten als einfache Objekte ab; `row.get` warf dort
// „row.get is not a function", jede Chat-Änderung an einer Web-Karte scheiterte.
describe('updateCard — Zeilenform', () => {
  beforeEach(() => {
    dbQuery.mockReset();
    dbQuery.mockResolvedValue([]);
  });

  it('ändert eine Web-Karte an ihrem Platz und lässt die Nachbarn stehen', async () => {
    doc = boardWith('', 'json');
    const out = await updateCard('b1', 'r1', { dueDate: '2026-12-05', title: 'Flyer drucken' });
    expect(out.applied).toEqual(['Titel', 'Fällig']);
    const rows = await persistedRows();
    expect(rows.map((r) => r.id)).toEqual(['r0', 'r1', 'r2']);
    expect(rows[1]).toMatchObject({
      createdBy: 'u1',
      cells: { 'field-title': 'Flyer drucken', 'field-due': '2026-12-05' },
    });
    expect(rows[0].cells).toEqual({ 'field-title': 'Davor' });
  });

  it('liest auch eine ältere Y.Map-Karte und schreibt sie als einfaches Objekt zurück', async () => {
    doc = boardWith('', 'ymap');
    await updateCard('b1', 'r1', { dueDate: '2026-12-05' });
    expect(doc.getArray('rows').get(0)).not.toBeInstanceOf(Y.Map);
    expect((await persistedRows())[0].cells).toMatchObject({
      'field-title': 'Plakate',
      'field-due': '2026-12-05',
    });
  });
});
