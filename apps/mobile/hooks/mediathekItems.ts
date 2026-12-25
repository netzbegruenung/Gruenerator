import { type MediathekItem } from '@gruenerator/contracts';
import { officeBoardMeta, type OfficeEntry } from '@gruenerator/shared/media-library';
import { designLabel } from '@gruenerator/shared/studio';

import { kindFromSubtype, type OfficeItem } from '../components/office/officeItem';

import { type RecentItem } from './useRecentActivity';

/**
 * One Mediathek entry in the shape `RecentItemsSection` draws. The id carries
 * the kind, because a media row, a Reel and a canvas can share a uuid space but
 * not a card; `mediathekEntryKey` reads it back.
 */
export function toLibraryCard(item: MediathekItem): RecentItem {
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
  if (item.kind === 'office') return officeCard(item, id);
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

export function mediathekEntryKey(item: MediathekItem): string {
  return `${item.kind}:${item.id}`;
}

function mediaLabel(item: Extract<MediathekItem, { kind: 'media' }>): string {
  if (item.mediaType === 'audio') return 'Audio';
  if (item.mediaType === 'video') return 'Video';
  return item.contentOrigin === 'ki' ? 'KI-Bild' : 'Bild';
}

/** The Video-Editor project's slug, from the `href` the server builds (`/studio/videoeditor/<slug>`). */
export function videoProjectSlug(href: string): string | null {
  const match = /^\/studio\/videoeditor\/([^/?#]+)/.exec(href);
  return match?.[1] ?? null;
}

/** The open target of a document, sheet, deck or board: `pushOfficeItem` picks its screen. */
export function officeItemOf(entry: OfficeEntry): OfficeItem {
  const base = { id: entry.id, title: entry.title, updatedAt: entry.updated_at };
  if (entry.document_subtype === 'boards') {
    const { boardType, preview } = officeBoardMeta(entry);
    return { ...base, kind: 'board', boardType, ...(preview ? { boardPreview: preview } : {}) };
  }
  // A deck someone shared is a canvas: it opens in the design viewer.
  if (entry.document_subtype === 'canvas') return { ...base, kind: 'canvas' };
  return { ...base, kind: kindFromSubtype(entry.document_subtype) };
}

/** Cards as „Zuletzt" draws them: sheets and PDFs are docs with their subtype. */
function officeCard(entry: OfficeEntry, id: string): RecentItem {
  const office = officeItemOf(entry);
  const shared = { id, title: entry.title, date: entry.updated_at, href: '' };
  if (office.kind === 'board') {
    return {
      ...shared,
      type: 'board',
      ...(office.boardType ? { boardType: office.boardType } : {}),
      ...(office.boardPreview ? { preview: office.boardPreview } : {}),
    };
  }
  if (office.kind === 'canvas' || office.kind === 'presentation') {
    return { ...shared, type: 'presentation' };
  }
  return { ...shared, type: 'doc', documentType: entry.document_subtype, content: entry.content };
}
