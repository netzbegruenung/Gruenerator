import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { describe, expect, it } from 'vitest';

import { feedItemHref } from './groupFeedPresentation';

const item = (kind: GroupFeedItem['kind'], over: Partial<GroupFeedItem> = {}): GroupFeedItem => ({
  key: `x:${kind}`,
  id: 'abc',
  contentType: 'collaborative_documents',
  kind,
  title: 'T',
  excerpt: null,
  thumbnailUrl: null,
  slug: null,
  sharedByName: null,
  sharedById: null,
  sharedAt: null,
  share: null,
  projectWrite: null,
  post: null,
  ...over,
});

describe('feedItemHref', () => {
  it('opens a PDF in the office route', () => {
    expect(feedItemHref(item('pdf'))).toBe('/office/abc');
  });

  it('opens a video project in the Video Editor by its slug, else by id', () => {
    expect(feedItemHref(item('video', { slug: 'mein-reel-Ab3xK9' }))).toBe(
      '/studio/videoeditor/mein-reel-Ab3xK9'
    );
    expect(feedItemHref(item('video'))).toBe('/studio/videoeditor/abc');
  });

  it('keeps the existing targets', () => {
    expect(feedItemHref(item('doc'))).toBe('/office/abc');
    expect(feedItemHref(item('sharepic'))).toBe('/studio/canvas/abc');
    expect(feedItemHref(item('board'))).toBe('/boards/abc');
  });
});
