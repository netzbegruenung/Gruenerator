import { type GlobalSearchItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { searchHitRoute } from './openSearchHit';

const hit = (over: Partial<GlobalSearchItem>): GlobalSearchItem => ({
  id: 'id-1',
  type: 'doc',
  title: 'Titel',
  subtitle: null,
  url: '/x',
  thumbnailUrl: null,
  updatedAt: null,
  ...over,
});

describe('searchHitRoute', () => {
  it('opens a chat by its thread id, not the web slug', () => {
    expect(searchHitRoute(hit({ type: 'chat', url: '/chat/mein-chat-abc123' }))).toEqual({
      pathname: '/(focused)/chat-conversation',
      params: { threadId: 'id-1' },
    });
  });

  it('opens a doc in the viewer of its subtype', () => {
    expect(searchHitRoute(hit({ subtitle: 'sheets' }))).toMatchObject({
      pathname: '/(fullscreen)/sheet-viewer',
    });
    expect(searchHitRoute(hit({ subtitle: 'boards' }))).toMatchObject({
      pathname: '/(fullscreen)/board-viewer',
    });
    expect(searchHitRoute(hit({ subtitle: null }))).toMatchObject({
      pathname: '/(fullscreen)/doc-editor',
    });
  });

  it('opens media by the share token in its url', () => {
    expect(searchHitRoute(hit({ type: 'media', url: '/share/tok42', subtitle: 'video' }))).toEqual({
      pathname: '/(fullscreen)/pushed-content',
      params: { shareToken: 'tok42', mediaType: 'video', title: 'Titel' },
    });
    expect(searchHitRoute(hit({ type: 'media', url: '/elsewhere' }))).toBeNull();
  });

  it('opens a notebook by id', () => {
    expect(searchHitRoute(hit({ type: 'notebook' }))).toEqual({
      pathname: '/notebook/[id]',
      params: { id: 'id-1', title: 'Titel' },
    });
  });
});
