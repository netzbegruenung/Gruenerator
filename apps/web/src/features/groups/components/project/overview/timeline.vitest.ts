import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { describe, expect, it } from 'vitest';

import { timelineEntries, timelineSentence } from './timeline';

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

describe('timelineEntries', () => {
  it('lists newest first, marks new ones and keeps only the limit', () => {
    const entries = timelineEntries(
      [
        item('alt', '2026-11-20T10:00:00'),
        item('heute', '2026-12-09T09:00:00'),
        item('gestern', '2026-12-08T23:00:00'),
        item('ohne', null),
      ],
      new Set(['heute']),
      3
    );
    expect(entries.map((e) => [e.item.key, e.isNew])).toEqual([
      ['heute', true],
      ['gestern', false],
      ['alt', false],
    ]);
  });
});

describe('timelineSentence', () => {
  it('quotes a post and names shared or added items', () => {
    expect(
      timelineSentence(item('p', null, { kind: 'post', title: 'Infostand am Samstag' }))
    ).toEqual({
      lead: 'Neuer Beitrag',
      object: null,
      after: '',
      quote: 'Infostand am Samstag',
    });
    expect(timelineSentence(item('d', null, { excerpt: 'Gliederung …' }))).toEqual({
      lead: '',
      object: 'Titel d',
      after: 'geteilt',
      quote: 'Gliederung …',
    });
    expect(timelineSentence(item('n', null, { kind: 'notebook' }))).toMatchObject({
      lead: 'Neues Notebook',
      object: 'Titel n',
    });
  });
});
