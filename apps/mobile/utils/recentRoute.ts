import { type RecentItem } from '@gruenerator/contracts';
import { type Href } from 'expo-router';

import { kindFromSubtype, officeRoute } from '../components/office/officeItem';
import { videoProjectSlug } from '../hooks/mediathekItems';

import { threadRoute } from './threadRoute';

/** The screen a row of the drawer's „Zuletzt" opens; null when the app has none. */
export function recentRoute(item: RecentItem): Href | null {
  const { id, title } = item;
  switch (item.kind) {
    case 'chat':
      return threadRoute({ id }).href;
    case 'doc':
      return officeRoute({ id, title, kind: kindFromSubtype(item.subtype ?? undefined) });
    case 'board':
      return officeRoute({ id, title, kind: 'board' });
    case 'sharepic':
      return officeRoute({ id, title, kind: 'canvas' });
    case 'notebook':
      return { pathname: '/(fullscreen)/web-viewer', params: { path: item.href, title } };
    case 'video': {
      if (item.subtype === 'reel') {
        return { pathname: '/(fullscreen)/subtitle-editor', params: { projectId: id } };
      }
      const slug = videoProjectSlug(item.href);
      return slug
        ? {
            pathname: '/(fullscreen)/web-viewer',
            params: { path: `/studio/videoeditor/${slug}`, title },
          }
        : null;
    }
  }
}
