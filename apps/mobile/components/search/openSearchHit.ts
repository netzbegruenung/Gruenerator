import { type GlobalSearchItem } from '@gruenerator/contracts';
import { type Href } from 'expo-router';

import { routeWithParams } from '../../types/routes';
import { threadRoute } from '../../utils/threadRoute';
import { kindFromSubtype, officeRoute, type OfficeKind } from '../office/officeItem';

/**
 * Where a hit of `/api/global-search` opens in the app. The server hands out
 * web paths (`/chat/<slug>`, `/docs/<id>` …); the app opens the same things by
 * id, so this reads `type` and `id` and only takes the share token from `url`.
 */
export function searchHitRoute(item: GlobalSearchItem): Href | null {
  switch (item.type) {
    case 'chat':
      return threadRoute({ id: item.id }).href;
    case 'doc':
      return officeRoute({ id: item.id, title: item.title, kind: docKind(item.subtitle) });
    case 'canvas':
      return {
        pathname: '/(fullscreen)/canvas-viewer',
        params: { id: item.id, title: item.title || 'Design' },
      };
    case 'media': {
      const shareToken = /^\/share\/([^/?#]+)/.exec(item.url)?.[1];
      if (!shareToken) return null;
      return {
        pathname: '/(fullscreen)/pushed-content',
        params: {
          shareToken,
          // The hit carries `alt_text ?? media_type`; only a video needs the player.
          mediaType: item.subtitle === 'video' ? 'video' : 'image',
          title: item.title,
        },
      };
    }
    case 'notebook':
      return routeWithParams('/notebook/[id]', { id: item.id, title: item.title });
  }
}

/** A doc hit's subtitle is its `document_subtype`. */
function docKind(subtype: string | null): OfficeKind {
  if (subtype === 'boards') return 'board';
  if (subtype === 'canvas') return 'canvas';
  return kindFromSubtype(subtype ?? undefined);
}
