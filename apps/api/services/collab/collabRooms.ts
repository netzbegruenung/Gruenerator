/**
 * Hocuspocus room names of shared content, and closing them after an access
 * change. The naming mirrors `checkRoomAccess` in
 * services/hocuspocus/src/auth.ts: a collaborative document's room is its id,
 * a chat thread's is `chat-<id>`, a project's presence room
 * `group-presence-<id>`.
 */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { siteRoom } from '../sites/siteDraftDoc.js';

import { closeCollabRooms } from './hocuspocusInternal.js';

const log = createLogger('collabRooms');

/**
 * Room of a `group_content_shares` content type + id, or null if it has none. A Website has
 * several: `roomsOfSites`.
 */
export function collabRoomForShare(contentType: string, contentId: string): string | null {
  switch (contentType) {
    case 'collaborative_documents':
    case 'canvas_template':
      return contentId;
    case 'chat_threads':
      return `chat-${contentId}`;
    default:
      return null;
  }
}

/**
 * The draft rooms of these Websites plus the doc rooms of their live articles: a Website role
 * also opens those (`siteRoleForDocument`). Reads `site_posts` only, so it still answers after
 * the site went to the trash; after a hard delete the articles are gone — ask before. Never
 * throws: the site rooms come back even when the lookup fails.
 */
export async function roomsOfSites(siteIds: string[]): Promise<string[]> {
  // Room names carry the id as Postgres writes it; a path parameter may not.
  const siteRooms = siteIds.map(siteRoom);
  if (siteIds.length === 0) return siteRooms;
  try {
    const posts = await getPostgresInstance().query<{ document_id: string }>(
      `SELECT document_id FROM site_posts
        WHERE site_id = ANY($1::uuid[]) AND document_id IS NOT NULL AND deleted_at IS NULL`,
      [siteIds]
    );
    return [...siteRooms, ...posts.map((post) => post.document_id)];
  } catch (err) {
    log.warn(
      `looking up the article docs of sites failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return siteRooms;
  }
}

/** Close the room of one shared item; a no-op for types without a room. Never throws. */
export async function closeShareRoom(contentType: string, contentId: string): Promise<void> {
  if (contentType === 'user_sites') {
    await closeCollabRooms(await roomsOfSites([contentId]));
    return;
  }
  const room = collabRoomForShare(contentType, contentId);
  if (room) await closeCollabRooms([room]);
}

/**
 * A project stopped granting access — a member left (`userId`) or the project
 * went to the trash or was archived (`null`: everyone). Close the rooms of everything shared
 * with it, plus the rooms of its own sites and its presence room. Never throws.
 */
export async function closeGroupCollabRooms(groupId: string, userId: string | null): Promise<void> {
  try {
    const shares = await getPostgresInstance().query<{ content_type: string; content_id: string }>(
      `SELECT content_type, content_id FROM group_content_shares
        WHERE group_id = $1
          AND content_type IN ('collaborative_documents', 'canvas_template', 'chat_threads', 'user_sites')`,
      [groupId]
    );
    // Websites, die dem Projekt gehören (nicht nur geteilt sind); getrashte haben keinen Raum.
    const sites = await getPostgresInstance().query<{ id: string }>(
      'SELECT id FROM user_sites WHERE group_id = $1 AND deleted_at IS NULL',
      [groupId]
    );
    const rooms = shares
      .filter((share) => share.content_type !== 'user_sites')
      .map((share) => collabRoomForShare(share.content_type, share.content_id))
      .filter((room): room is string => room !== null);
    const siteIds = shares
      .filter((share) => share.content_type === 'user_sites')
      .map((share) => share.content_id)
      .concat(sites.map((site) => site.id));
    const siteRooms = await roomsOfSites([...new Set(siteIds)]);
    await closeCollabRooms(
      [...new Set([...rooms, ...siteRooms]), `group-presence-${groupId}`],
      userId
    );
  } catch (err) {
    log.warn(
      `closing the collab rooms of group ${groupId} failed: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}
