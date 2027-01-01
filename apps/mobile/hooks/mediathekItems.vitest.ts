import { type EditableMediathekItem } from '@gruenerator/shared/media-library';
import { describe, expect, it } from 'vitest';

import { mediathekEntryKey, officeItemOf, toLibraryCard, videoProjectSlug } from './mediathekItems';

// Boundary cast: fixtures carry only the fields the mapping reads.
const item = (fields: Record<string, unknown>) => fields as unknown as EditableMediathekItem;

describe('toLibraryCard', () => {
  it('keys a card by kind and id, so equal uuids of two kinds stay apart', () => {
    const canvas = item({
      kind: 'canvas',
      id: 'a',
      title: 'X',
      date: '2026-12-01',
      href: '/studio/canvas/a',
    });
    const reel = item({ kind: 'video', id: 'a', title: 'Y', date: '2026-12-01', href: '/reel/a' });
    expect(toLibraryCard(canvas).id).not.toBe(toLibraryCard(reel).id);
    expect(mediathekEntryKey(canvas)).toBe('canvas:a');
  });

  it("names a design after its format, like web's card", () => {
    const story = item({
      kind: 'canvas',
      id: 'a',
      title: 'Plakat',
      date: '2026-12-01',
      href: '/studio/canvas/a',
      format: 'story-portrait',
    });
    expect(toLibraryCard(story)).toMatchObject({ type: 'canvas', kindLabel: 'Story' });
  });

  it('tells KI-Bilder from uploaded images', () => {
    const base = { kind: 'media', id: 'm', title: '', createdAt: '2026-12-01', shareToken: 't' };
    expect(toLibraryCard(item({ ...base, mediaType: 'image', contentOrigin: 'ki' }))).toMatchObject(
      {
        kindLabel: 'KI-Bild',
        title: 'Ohne Titel',
        href: '/share/t',
      }
    );
    expect(toLibraryCard(item({ ...base, mediaType: 'image' })).kindLabel).toBe('Bild');
    expect(toLibraryCard(item({ ...base, mediaType: 'audio' })).kindLabel).toBe('Audio');
  });
});

describe('videoProjectSlug', () => {
  it('reads the slug from the server-built href', () => {
    expect(videoProjectSlug('/studio/videoeditor/mein-reel-ab12cd')).toBe('mein-reel-ab12cd');
    expect(videoProjectSlug('/studio/videoeditor/mein-reel-ab12cd?x=1')).toBe('mein-reel-ab12cd');
  });

  it('gives null for anything else', () => {
    expect(videoProjectSlug('/studio/canvas/a')).toBeNull();
  });
});

describe('office entries', () => {
  const office = (document_subtype: string, content = '') =>
    item({
      kind: 'office',
      id: 'o1',
      title: 'Antrag',
      updated_at: '2026-12-14T10:00:00Z',
      document_subtype,
      content,
      creator_name: 'Ada',
      access_type: 'owner',
      group_shares: [],
    }) as Extract<EditableMediathekItem, { kind: 'office' }>;

  it('draws a document with its excerpt and a sheet as a table', () => {
    expect(toLibraryCard(office('docs', 'Erster Absatz'))).toMatchObject({
      id: 'office:o1',
      type: 'doc',
      documentType: 'docs',
      content: 'Erster Absatz',
    });
    expect(toLibraryCard(office('sheets'))).toMatchObject({ type: 'doc', documentType: 'sheets' });
  });

  it('reads the board type and preview from the content, and survives a broken one', () => {
    const preview = { columns: [{ title: 'Zu erledigen', count: 2 }] };
    const card = toLibraryCard(
      office('boards', JSON.stringify({ board_type: 'whiteboard', preview }))
    );
    expect(card).toMatchObject({ type: 'board', boardType: 'whiteboard', preview });
    expect(toLibraryCard(office('boards', '<blockgroup>'))).toMatchObject({
      type: 'board',
      boardType: 'kanban',
    });
  });

  it('opens each kind in its own viewer', () => {
    expect(officeItemOf(office('docs')).kind).toBe('doc');
    expect(officeItemOf(office('sheets')).kind).toBe('sheet');
    expect(officeItemOf(office('presentations')).kind).toBe('presentation');
    expect(officeItemOf(office('pdf')).kind).toBe('pdf');
    expect(officeItemOf(office('boards')).kind).toBe('board');
    expect(officeItemOf(office('canvas')).kind).toBe('canvas');
  });
});
