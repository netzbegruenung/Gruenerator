/**
 * Je Landesverband der neueste Instagram-Post mit Bild, für `/friends`. Gelesen
 * wird der Bestand der LV-Notebooks, nicht `social_media_examples`: nur er trägt
 * eine selbst gehostete Vorschau.
 */
import {
  FRIEND_LANDESVERBAND_LABELS,
  friendLandesverbandSchema,
  type FriendLvPostsResponse,
} from '@gruenerator/contracts';

import { getQdrantInstance } from '../../database/services/QdrantService/index.js';
import {
  INSTAGRAM_FIELDS,
  INSTAGRAM_TYPE,
  LV_COLLECTION,
  toInstagramPost,
} from '../notebook/notebookOverviewService.js';

const DAYS = 30;
/** Alle zusammen posten in 30 Tagen etwa 250-mal; gelesen wird ab dem neuesten. */
const LIMIT = 500;

export async function loadLvPosts(now = Date.now()): Promise<FriendLvPostsResponse> {
  const qdrant = getQdrantInstance();
  await qdrant.init();
  const { points } = await qdrant.readClient(LV_COLLECTION).scroll(LV_COLLECTION, {
    filter: {
      must: [
        { key: 'chunk_index', match: { value: 0 } },
        { key: 'content_type', match: { value: INSTAGRAM_TYPE } },
        { key: 'published_at', range: { gte: new Date(now - DAYS * 86_400_000).toISOString() } },
      ],
    },
    order_by: { key: 'published_at', direction: 'desc' },
    limit: LIMIT,
    with_payload: [...INSTAGRAM_FIELDS, 'landesverband'],
    with_vector: false,
  });

  const newest = new Map<string, FriendLvPostsResponse['posts'][number]>();
  for (const { id, payload } of points) {
    // Fraktionskonten tragen `<LV>-F` (Roster in `config/landesverbaendeSocialAccounts.ts`).
    const code = friendLandesverbandSchema.safeParse(
      String(payload?.landesverband).replace(/-F$/, '')
    );
    if (!code.success || code.data === 'none') continue;
    const landesverband = FRIEND_LANDESVERBAND_LABELS[code.data];
    const post = toInstagramPost(id, payload ?? {});
    if (post?.imagePath && !newest.has(landesverband))
      newest.set(landesverband, { ...post, landesverband });
  }
  return { posts: [...newest.values()] };
}
