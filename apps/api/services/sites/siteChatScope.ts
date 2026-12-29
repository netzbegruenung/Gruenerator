/**
 * Binds a chat turn to the Website open in the editor („KI-Seitenleiste“).
 *
 * The client names the site in `currentSite`; this is the one place that decides whether the
 * turn may act on it: editor role or higher, checked per turn like every write. Without the
 * role the field is ignored and the turn runs as an ordinary chat.
 */
import { type SiteScope } from '../../agents/langgraph/ChatGraph/types.js';
import { type StreamBody } from '../../routes/chat/services/streamContext.js';

import { findSitePost } from './blog/postService.js';
import { requireSiteRole } from './siteAccess.js';
import { readSiteOutline } from './siteDraftOps.js';

/** Above this the outline stays out of the prompt; the model reads it with `sites_lesen`. */
export const SITE_SCOPE_OUTLINE_MAX = 24_000;

type CurrentSite = NonNullable<StreamBody['currentSite']>;

export async function resolveSiteScope(
  userId: string,
  current: CurrentSite
): Promise<SiteScope | null> {
  const access = await requireSiteRole(current.id, userId, 'editor');
  if (typeof access === 'string') return null;
  const role = access.role === 'admin' ? 'admin' : 'editor';
  // From the article editor the turn is about that article; the site's outline is not needed.
  if (current.postId) {
    const post = await findSitePost(userId, current.id, current.postId);
    if (!post.ok) return null;
    const read = await readSiteOutline(userId, current.id);
    const subdomain = read.ok ? read.outline.subdomain : '';
    return {
      siteId: current.id,
      subdomain,
      title: (read.ok && read.outline.page.site_title) || subdomain,
      role,
      selection: null,
      outline: null,
      article: { id: post.value.id, title: post.value.title },
    };
  }
  const read = await readSiteOutline(userId, current.id);
  if (!read.ok) return null;
  const outlineJson = JSON.stringify(read.outline);
  const selection = {
    ...(current.pageId ? { pageId: current.pageId } : {}),
    ...(current.blockId ? { blockId: current.blockId } : {}),
    ...(current.itemId ? { itemId: current.itemId } : {}),
  };
  return {
    siteId: current.id,
    subdomain: read.outline.subdomain,
    title: read.outline.page.site_title || read.outline.subdomain,
    role,
    selection: Object.keys(selection).length > 0 ? selection : null,
    outline: outlineJson.length <= SITE_SCOPE_OUTLINE_MAX ? outlineJson : null,
  };
}
