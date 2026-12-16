import { describe, expect, it } from 'vitest';

import {
  addBoardStatusColumns,
  applyBoardAssigneeChange,
  applyBoardCardChanges,
  buildBoardCardRow,
  isNewBoardCard,
  boardAssigneeUserIds,
  parseBoardAssignees,
  serializeBoardAssignees,
  type BoardAssignee,
} from './boardCards.js';

const anna: BoardAssignee = { id: 'a1', name: 'Anna', avatarRobotId: 2 };
const ben: BoardAssignee = { id: 'b1', name: 'Ben', avatarRobotId: 1 };

describe('parseBoardAssignees', () => {
  it('liest das JSON-Array des Web-Boards', () => {
    expect(parseBoardAssignees(JSON.stringify([anna, ben]))).toEqual([anna, ben]);
  });

  it('macht aus einem nackten Namen (alter Chat-Schreibweg) einen Eintrag ohne Id', () => {
    expect(parseBoardAssignees('Mia')).toEqual([{ id: '', name: 'Mia', avatarRobotId: 1 }]);
  });

  it('leere Zelle → keine Zuständigen', () => {
    expect(parseBoardAssignees('')).toEqual([]);
    expect(parseBoardAssignees(null)).toEqual([]);
  });
});

describe('applyBoardAssigneeChange', () => {
  it('add hängt an und doppelt nicht', () => {
    expect(applyBoardAssigneeChange([anna], { mode: 'add', person: ben })).toEqual([anna, ben]);
    expect(applyBoardAssigneeChange([anna], { mode: 'add', person: anna })).toEqual([anna]);
  });

  it('replace ersetzt alle, null leert', () => {
    expect(applyBoardAssigneeChange([anna, ben], { mode: 'replace', person: ben })).toEqual([ben]);
    expect(applyBoardAssigneeChange([anna], { mode: 'replace', person: null })).toEqual([]);
  });

  it('remove nimmt über die Id heraus, einen Alt-Eintrag über den Namen', () => {
    expect(applyBoardAssigneeChange([anna, ben], { mode: 'remove', person: anna })).toEqual([ben]);
    const legacy = parseBoardAssignees('Mia');
    expect(
      applyBoardAssigneeChange(legacy, {
        mode: 'remove',
        person: { id: '', name: 'mia', avatarRobotId: 1 },
      })
    ).toEqual([]);
  });

  it('das Ergebnis zählt fürs Tagesbriefing (Profil-Ids lesbar)', () => {
    const cell = serializeBoardAssignees(
      applyBoardAssigneeChange(parseBoardAssignees('Mia'), { mode: 'add', person: anna })
    );
    expect(boardAssigneeUserIds(cell)).toEqual(['a1']);
    expect(serializeBoardAssignees([])).toBe('');
  });
});

describe('buildBoardCardRow', () => {
  const fields = [
    { id: 'field-status', typeOptions: { options: [{ id: 's-1', name: 'In Arbeit' }] } },
  ];
  const ctx = { userId: 'u1', now: '2026-12-10T10:00:00.000Z', id: 'row-1' };

  it('löst einen Spaltennamen auf die Spalten-Id auf', () => {
    expect(
      buildBoardCardRow({ title: 'A', status: 'in arbeit ' }, fields, ctx).cells['field-status']
    ).toBe('s-1');
  });

  it('lässt einen unbekannten Status stehen', () => {
    expect(
      buildBoardCardRow({ title: 'A', status: 'Später' }, fields, ctx).cells['field-status']
    ).toBe('Später');
  });

  it('schreibt eine aufgelöste Person als JSON-Array wie das Web', () => {
    const row = buildBoardCardRow(
      { title: 'A', assignee: { id: 'p1', name: 'Maria', avatarRobotId: 3 } },
      fields,
      ctx
    );
    expect(JSON.parse(row.cells['field-assignee'] as string)).toEqual([
      { id: 'p1', name: 'Maria', avatarRobotId: 3 },
    ]);
  });

  it('übernimmt einen Freitext-Namen (MCP-Altweg) als Text', () => {
    expect(
      buildBoardCardRow({ title: 'A', assignee: 'Maria' }, fields, ctx).cells['field-assignee']
    ).toBe('Maria');
  });

  it('schreibt genau die sieben Zellen und die Metadaten', () => {
    const row = buildBoardCardRow({ title: 'A', dueDate: '2026-12-24' }, fields, ctx);
    expect(Object.keys(row.cells).sort()).toEqual([
      'field-assignee',
      'field-description',
      'field-due-date',
      'field-labels',
      'field-linked-docs',
      'field-status',
      'field-title',
    ]);
    expect(row).toMatchObject({ id: 'row-1', createdBy: 'u1', createdAt: ctx.now });
    expect(row.cells['field-due-date']).toBe('2026-12-24');
    expect(row.cells['field-labels']).toEqual([]);
    expect(row.cells['field-linked-docs']).toBe('[]');
  });
});

describe('isNewBoardCard', () => {
  it('nimmt Titel mit optionalen Feldern und Person an', () => {
    expect(isNewBoardCard({ title: 'A', assignee: { id: 'p', name: 'M', avatarRobotId: 1 } })).toBe(
      true
    );
    expect(isNewBoardCard({ title: 'A', dueDate: null, assignee: 'Maria' })).toBe(true);
  });
  it('lehnt fehlenden Titel und falsche Typen ab', () => {
    expect(isNewBoardCard({})).toBe(false);
    expect(isNewBoardCard({ title: 'A', status: 3 })).toBe(false);
    expect(isNewBoardCard({ title: 'A', assignee: { name: 'M' } })).toBe(false);
  });
});

describe('applyBoardCardChanges', () => {
  const fields = [
    { id: 'field-status', typeOptions: { options: [{ id: 's-done', name: 'Erledigt' }] } },
  ];
  const rows = (assignee = '') => [
    { id: 'r0', cells: { 'field-title': 'Davor' }, createdBy: 'u1', createdAt: 'x' },
    {
      id: 'r1',
      cells: { 'field-title': 'Plakate', 'field-assignee': assignee },
      createdBy: 'u1',
      createdAt: 'x',
    },
  ];

  it('lehnt eine unbekannte Karte mit dem get_cards-Hinweis ab', () => {
    const r = applyBoardCardChanges(fields, rows(), 'zz', 'b1', { title: 'T' });
    expect(r).toMatchObject({ ok: false, reason: 'card_not_found' });
    expect(!r.ok && r.refusal).toContain('get_cards');
  });

  it('lehnt einen unbekannten Status mit seinem Namen ab', () => {
    const r = applyBoardCardChanges(fields, rows(), 'r1', 'b1', { status: 'Später' });
    expect(r).toMatchObject({ ok: false, reason: 'unknown_status' });
    expect(!r.ok && r.refusal).toContain('Später');
  });

  it('ändert Titel, Status per Name und Termin an der richtigen Stelle', () => {
    const r = applyBoardCardChanges(fields, rows(), 'r1', 'b1', {
      title: 'Flyer',
      status: 'erledigt',
      dueDate: '2026-12-05',
    });
    if (!r.ok) throw new Error(r.refusal);
    expect(r.index).toBe(1);
    expect(r.applied).toEqual(['Titel', 'Status', 'Fällig']);
    expect(r.row.cells).toMatchObject({
      'field-title': 'Flyer',
      'field-status': 's-done',
      'field-due-date': '2026-12-05',
    });
    expect(r.row.createdBy).toBe('u1');
    expect(r.cardTitle).toBe('Flyer');
  });

  it('meldet eine neue Person und behält einen Alt-Namen', () => {
    const r = applyBoardCardChanges(fields, rows('Mia'), 'r1', 'b1', {
      assignees: { mode: 'add', person: anna },
    });
    if (!r.ok) throw new Error(r.refusal);
    expect(r.applied).toEqual(['Zuständig']);
    expect(r.addedAssigneeIds).toEqual(['a1']);
    expect(r.assigneeNames).toEqual(['Mia', 'Anna']);
  });

  it('wer schon zuständig ist, ändert nichts', () => {
    const r = applyBoardCardChanges(fields, rows(JSON.stringify([anna])), 'r1', 'b1', {
      assignees: { mode: 'add', person: anna },
    });
    expect(r).toMatchObject({ ok: true, applied: [], addedAssigneeIds: [] });
  });
});

describe('addBoardStatusColumns', () => {
  const fields = [
    { id: 'field-title', typeOptions: {} },
    {
      id: 'field-status',
      name: 'Status',
      typeOptions: { options: [{ id: 's1', name: 'Offen', color: '#7c9885' }] },
    },
  ];

  it('hängt neue Spalten hinten an und ersetzt das Status-Feld an seinem Index', () => {
    const result = addBoardStatusColumns(fields, ['In Prüfung', ' Archiv ']);
    expect(result?.index).toBe(1);
    expect(result?.added.map((o) => o.name)).toEqual(['In Prüfung', 'Archiv']);
    const options = (result?.field.typeOptions as { options: Array<{ id: string; color: string }> })
      .options;
    expect(options).toHaveLength(3);
    expect(options[1]?.id).toMatch(/^status-in-pru-fung-/);
    expect(options.every((o) => o.color !== 'transparent')).toBe(true);
    expect(result?.field['name']).toBe('Status');
  });

  it('legt einen vorhandenen Namen nicht doppelt an', () => {
    const result = addBoardStatusColumns(fields, ['offen']);
    expect(result?.added).toEqual([]);
    expect(result?.existing).toEqual(['offen']);
  });

  it('gibt null ohne Status-Feld', () => {
    expect(addBoardStatusColumns([{ id: 'field-title' }], ['A'])).toBeNull();
  });
});
