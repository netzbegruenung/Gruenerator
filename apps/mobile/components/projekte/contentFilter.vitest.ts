import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { describe, expect, it } from 'vitest';

import { areaItems, kindFilters } from './contentFilter';

const item = (over: Partial<GroupFeedItem> & Pick<GroupFeedItem, 'kind'>): GroupFeedItem =>
  ({
    key: `${over.kind}-${over.id ?? 'x'}`,
    id: 'x',
    title: 't',
    sharedAt: null,
    ...over,
  }) as GroupFeedItem;

describe('areaItems', () => {
  const deck = item({ kind: 'sharepic', id: 'deck', format: 'slide-16-9' });
  const pic = item({ kind: 'sharepic', id: 'pic', format: 'instagram' });
  const video = item({ kind: 'video', id: 'vid' });
  const pdf = item({ kind: 'pdf', id: 'pdf' });
  const all = [deck, pic, video, pdf];

  it('puts a presentation in office, not studio', () => {
    expect(areaItems(all, 'office')).toContain(deck);
    expect(areaItems(all, 'studio')).not.toContain(deck);
  });

  it('puts a plain sharepic in studio, not office', () => {
    expect(areaItems(all, 'studio')).toContain(pic);
    expect(areaItems(all, 'office')).not.toContain(pic);
  });

  it('puts video in studio and pdf in office', () => {
    expect(areaItems(all, 'studio')).toContain(video);
    expect(areaItems(all, 'office')).toContain(pdf);
  });

  it('sorts newest first', () => {
    const a = item({ kind: 'doc', id: 'a', sharedAt: '2026-12-01T10:00:00Z' });
    const b = item({ kind: 'doc', id: 'b', sharedAt: '2026-12-05T10:00:00Z' });
    expect(areaItems([a, b], 'office').map((i) => i.id)).toEqual(['b', 'a']);
  });
});

describe('kindFilters', () => {
  it('lists only present kinds in registry order with plural labels', () => {
    const items = [
      item({ kind: 'doc', id: '1' }),
      item({ kind: 'doc', id: '2' }),
      item({ kind: 'sheet', id: '3' }),
    ];
    expect(kindFilters(items)).toEqual([
      { kind: 'doc', label: 'Docs' },
      { kind: 'sheet', label: 'Sheets' },
    ]);
  });

  it('shows a presentation as pres', () => {
    const deck = item({ kind: 'sharepic', format: 'slide-16-9' });
    expect(kindFilters([deck])).toEqual([{ kind: 'pres', label: 'Präsentationen' }]);
  });
});
