import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { describe, expect, it } from 'vitest';

import { timelineDays, timelineSentence } from './timeline';

const item = (key: string, sharedAt: string | null, over: Partial<GroupFeedItem> = {}) =>
  ({
    key,
    id: key,
    contentType: 'documents',
    kind: 'doc',
    title: `Titel ${key}`,
    excerpt: null,
    thumbnailUrl: null,
    slug: null,
    sharedByName: 'Lena',
    sharedById: 'u2',
    sharedAt,
    share: null,
    projectWrite: null,
    post: null,
    ...over,
  }) as GroupFeedItem;

const now = new Date('2026-12-09T15:00:00');

describe('timelineDays', () => {
  it('groups newest first into Heute, Gestern, Diese Woche and Früher', () => {
    const days = timelineDays(
      [
        item('alt', '2026-11-20T10:00:00'),
        item('heute', '2026-12-09T09:00:00'),
        item('gestern', '2026-12-08T23:00:00'),
        item('woche', '2026-12-05T10:00:00'),
        item('ohne', null),
      ],
      new Set(['heute']),
      10,
      now
    );
    expect(days.map((d) => [d.label, d.entries.map((e) => e.item.key)])).toEqual([
      ['Heute', ['heute']],
      ['Gestern', ['gestern']],
      ['Diese Woche', ['woche']],
      ['Früher', ['alt', 'ohne']],
    ]);
    expect(days[0]?.entries[0]?.isNew).toBe(true);
    expect(days[1]?.entries[0]?.isNew).toBe(false);
  });

  it('keeps only the newest entries up to the limit', () => {
    const days = timelineDays(
      [item('a', '2026-12-09T08:00:00'), item('b', '2026-12-09T09:00:00')],
      new Set(),
      1,
      now
    );
    expect(days).toEqual([
      { label: 'Heute', entries: [{ item: expect.objectContaining({ key: 'b' }), isNew: false }] },
    ]);
  });
});

describe('timelineSentence', () => {
  it('quotes a post and names shared or added items', () => {
    expect(
      timelineSentence(item('p', null, { kind: 'post', title: 'Infostand am Samstag' }))
    ).toEqual({
      verb: 'hat einen Beitrag geschrieben',
      object: null,
      after: '',
      quote: 'Infostand am Samstag',
    });
    expect(timelineSentence(item('d', null, { excerpt: 'Gliederung …' }))).toEqual({
      verb: 'hat',
      object: 'Titel d',
      after: 'geteilt',
      quote: 'Gliederung …',
    });
    expect(timelineSentence(item('n', null, { kind: 'notebook' }))).toMatchObject({
      verb: 'hat das Notebook',
      after: 'hinzugefügt',
    });
  });
});
