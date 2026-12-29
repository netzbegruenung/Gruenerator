import { type RecentItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { recentRoute } from './recentRoute';

const item = (over: Partial<RecentItem>): RecentItem => ({
  kind: 'doc',
  id: 'x1',
  title: 'Titel',
  date: '2026-12-28T10:00:00.000Z',
  href: '/office/x1',
  isOwner: true,
  subtype: null,
  ...over,
});

describe('recentRoute', () => {
  it.each([
    [item({}), '/(fullscreen)/doc-editor'],
    [item({ subtype: 'pdf' }), '/(fullscreen)/web-viewer'],
    [item({ kind: 'board' }), '/(fullscreen)/board-viewer'],
    [item({ kind: 'sharepic' }), '/(fullscreen)/canvas-viewer'],
    [item({ kind: 'video', subtype: 'reel' }), '/(fullscreen)/subtitle-editor'],
  ])('opens each format in its editor', (entry, pathname) => {
    expect(recentRoute(entry)).toMatchObject({ pathname });
  });

  it('opens notebooks and video projects in the web viewer', () => {
    expect(recentRoute(item({ kind: 'notebook', href: '/notebooks/a-b12345' }))).toMatchObject({
      params: { path: '/notebooks/a-b12345' },
    });
    expect(
      recentRoute(item({ kind: 'video', href: '/studio/videoeditor/film-b12345' }))
    ).toMatchObject({ params: { path: '/studio/videoeditor/film-b12345' } });
    expect(recentRoute(item({ kind: 'video', href: '/studio' }))).toBeNull();
  });
});
