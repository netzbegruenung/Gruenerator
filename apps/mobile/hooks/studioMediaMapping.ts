import { type ShareListItem } from '@gruenerator/contracts';
import { isProfilbildShare } from '@gruenerator/shared/profilbild';

import { type RecentItem } from './useRecentActivity';

function shareToItem(share: ShareListItem): RecentItem {
  const blurhash = (share.imageMetadata as { blurhash?: unknown }).blurhash;
  return {
    // The share token, not a row id — `useOpenRecentItem` hands this straight to
    // the in-app viewer as `shareToken`.
    id: share.shareToken,
    title: share.title || 'Ohne Titel',
    date: share.createdAt,
    type: 'image',
    href: `/share/${share.shareToken}`,
    // `thumbnailUrl` is the signed `/api/thumbs/media/…` tile: it carries a
    // version segment, so it is served `immutable` for a year. The composed
    // `/preview` path is the fallback, and it is the reason this matters — that
    // URL has no version, an edit rewrites the bytes under the same token, and
    // the route therefore caps freshness at five minutes. Every app start more
    // than five minutes after the last one refetched all eighteen tiles.
    //
    // The fallback stays because a shipped binary may be talking to an API
    // older than the field, and because a row with no picture (audio, a
    // posterless video) mints nothing.
    thumbnailUrl: share.thumbnailUrl ?? `/api/share/${share.shareToken}/preview?w=400&fmt=webp`,
    // Pre-generated into `image_metadata` at upload. It is the only thing that
    // helps the genuinely first load, which no cache can: the tile draws the
    // blur immediately instead of sitting blank until the bytes land.
    ...(typeof blurhash === 'string' ? { blurhash } : {}),
    ...(isProfilbildShare(share) ? { editor: 'profilbild' as const } : {}),
  };
}

/**
 * ISO strings from Postgres: lexicographic order is chronological order.
 *
 * Defensive against a non-string `date`: a single malformed row used to throw
 * "undefined is not a function" out of `Array.sort` and take the whole screen
 * down with it (a `Date` has no `localeCompare`). Sorting is not worth a blank
 * screen — an unusable timestamp sorts last instead.
 */
function byDateDesc(a: RecentItem, b: RecentItem): number {
  const left = typeof a.date === 'string' ? a.date : '';
  const right = typeof b.date === 'string' ? b.date : '';
  return right.localeCompare(left);
}

/** Saved Profilbilder, newest first — they reopen in the native editor. */
export function toProfilbildItems(shares: ShareListItem[]): RecentItem[] {
  return shares
    .filter((share) => isProfilbildShare(share))
    .map(shareToItem)
    .sort(byDateDesc);
}
