import { designLabel } from '@gruenerator/shared/studio';

import { type AppMediathekItem } from './useMediathek';
import { type RecentItem } from './useRecentActivity';

/**
 * One Mediathek entry in the shape `RecentItemsSection` draws. The id carries
 * the kind, because a media row, a Reel and a canvas can share a uuid space but
 * not a card; `mediathekEntryKey` reads it back.
 */
export function toLibraryCard(item: AppMediathekItem): RecentItem {
  const id = mediathekEntryKey(item);
  if (item.kind === 'media') {
    return {
      id,
      title: item.title || item.originalFilename || 'Ohne Titel',
      date: item.createdAt,
      type: item.mediaType === 'image' ? 'image' : 'video',
      href: `/share/${item.shareToken}`,
      ...(item.thumbnailUrl ? { thumbnailUrl: item.thumbnailUrl } : {}),
      kindLabel: mediaLabel(item),
    };
  }
  return {
    id,
    title: item.title || 'Ohne Titel',
    date: item.date,
    type: item.kind === 'canvas' ? 'canvas' : 'video',
    href: item.href,
    ...(item.thumbnailUrl ? { thumbnailUrl: item.thumbnailUrl } : {}),
    ...(item.creatorName ? { creatorName: item.creatorName } : {}),
    ...(item.accessType ? { accessType: item.accessType } : {}),
    // Web's card line: a design is named after its format (`LinkedEntryCard`).
    kindLabel:
      item.kind === 'canvas' ? designLabel(item) : item.kind === 'video' ? 'Reel' : 'Videoprojekt',
  };
}

export function mediathekEntryKey(item: AppMediathekItem): string {
  return `${item.kind}:${item.id}`;
}

function mediaLabel(item: Extract<AppMediathekItem, { kind: 'media' }>): string {
  if (item.mediaType === 'audio') return 'Audio';
  if (item.mediaType === 'video') return 'Video';
  return item.contentOrigin === 'ki' ? 'KI-Bild' : 'Bild';
}

/** The Video-Editor project's slug, from the `href` the server builds (`/studio/videoeditor/<slug>`). */
export function videoProjectSlug(href: string): string | null {
  const match = /^\/studio\/videoeditor\/([^/?#]+)/.exec(href);
  return match?.[1] ?? null;
}
