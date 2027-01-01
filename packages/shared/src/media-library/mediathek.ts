import {
  type CanvasFormatId,
  type MediathekFilter,
  type MediathekItem,
} from '@gruenerator/contracts';

import { ApiError, getContractsClient, getGlobalApiClient } from '../api/index.js';

import { deleteMedia } from './api/index.js';
import { LinkedArticleError } from './linkedArticle.js';
import { removeOfficeEntry, renameOfficeEntry } from './officeEntries.js';
import { type SortOrder } from './types.js';

/**
 * „Deine Inhalte" of the Workplace, the same calls for web and app: one list
 * (`GET /api/content/mediathek`) and the card actions on it. What a platform
 * refreshes afterwards stays its own.
 *
 * Under `['content']` because the endpoint is `/api/content/mediathek`: a
 * restore from the Papierkorb invalidates that prefix for every kind.
 */
export const MEDIATHEK_QUERY_KEY = ['content', 'mediathek'] as const;

/** Everything but websites: those are renamed, copied and deleted through the Sites API. */
export type EditableMediathekItem = Exclude<MediathekItem, { kind: 'site' }>;

export interface MediathekQuery {
  typ: MediathekFilter;
  search: string;
  sort: SortOrder;
  /** Narrows to the designs of one format. */
  format: CanvasFormatId | null;
  /** Websites too, for a caller that has a card for them. */
  sites?: boolean;
}

export const mediathekQueryKey = (q: MediathekQuery) =>
  [...MEDIATHEK_QUERY_KEY, q.typ, q.search, q.sort, q.format, q.sites ?? false] as const;

/**
 * Longest search term sent. The term travels in the query string: a pasted
 * speech (~9 KB) drew 414 URI Too Long from nginx. Nothing searchable is that
 * long, so the start of a paste is as good a term as all of it.
 */
export const MEDIATHEK_SEARCH_MAX_CHARS = 200;

/** One page of the list, documents and boards included (`office=1`; older app builds never send it). */
export async function fetchMediathekPage(q: MediathekQuery, offset: number, limit: number) {
  // Drop a high surrogate if the UTF-16 limit splits an emoji pair.
  const search = q.search
    .trim()
    .slice(0, MEDIATHEK_SEARCH_MAX_CHARS)
    .replace(/[\uD800-\uDBFF]$/, '');
  const res = await getContractsClient().content.listMediathek({
    query: {
      typ: q.typ,
      sort: q.sort,
      limit: String(limit),
      offset: String(offset),
      ...(search ? { search } : {}),
      ...(q.format ? { format: q.format } : {}),
      office: '1',
      ...(q.sites ? { sites: '1' as const } : {}),
    },
  });
  if (res.status !== 200)
    throw new ApiError(res.status, 'Deine Inhalte konnten nicht geladen werden.');
  return res.body;
}

/** An item as the cards hold it: web maps a media item to its own shape and keeps only its id. */
export type MediathekItemRef =
  { kind: 'media'; id: string } | Exclude<EditableMediathekItem, { kind: 'media' }>;

/**
 * Moves the item to the Papierkorb; true when that worked. A blog article's document is refused
 * with `LinkedArticleError`.
 */
export async function deleteMediathekItem(item: MediathekItemRef): Promise<boolean> {
  try {
    if (item.kind === 'media') return (await deleteMedia(item.id)).success;
    if (item.kind === 'office') return (await removeOfficeEntry(item)) === 200;
    const client = getContractsClient();
    if (item.kind === 'canvas') {
      return (await client.canvas.remove({ params: { id: item.id } })).status === 200;
    }
    if (item.kind === 'videoProject') {
      return (await client.videoProjects.delete({ params: { id: item.id } })).status === 200;
    }
    // A Reel: its endpoint comes with the row. The client's base already ends in /api.
    await getGlobalApiClient().delete(item.deleteEndpoint.replace(/^\/api/, ''));
    return true;
  } catch (err) {
    if (err instanceof LinkedArticleError) throw err;
    console.warn('[mediathek] delete failed', err);
    return false;
  }
}

/** A copy of a design, Reel or Video-Editor project next to the original; true when that worked. */
export async function duplicateMediathekItem(
  item: Exclude<EditableMediathekItem, { kind: 'media' | 'office' }>
): Promise<boolean> {
  const client = getContractsClient();
  const res =
    item.kind === 'canvas'
      ? await client.canvas.clone({ params: { id: item.id }, body: {} })
      : item.kind === 'videoProject'
        ? await client.videoProjects.duplicate({ params: { id: item.id } })
        : await client.subtitler.duplicateProject({ params: { projectId: item.id } });
  return res.status === 201;
}

/** A new title for anything but a media file (that goes through `mediaApi.updateMedia`); true when that worked. */
export async function renameMediathekItem(
  item: Exclude<EditableMediathekItem, { kind: 'media' }>,
  title: string
): Promise<boolean> {
  if (item.kind === 'office') return (await renameOfficeEntry(item, title)) === 200;
  const client = getContractsClient();
  const res =
    item.kind === 'canvas'
      ? await client.canvas.update({ params: { id: item.id }, body: { title } })
      : item.kind === 'videoProject'
        ? await client.videoProjects.update({ params: { id: item.id }, body: { title } })
        : await client.subtitler.updateProject({ params: { projectId: item.id }, body: { title } });
  return res.status === 200;
}
