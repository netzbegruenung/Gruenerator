/**
 * Die neuesten Instagram-Posts des Landesverbands für `/friends`. Gelesen wird
 * der Bestand des LV-Notebooks, nicht `social_media_examples`: nur er trägt
 * eine selbst gehostete Vorschau.
 */
import { type FriendLvPostsResponse } from '@gruenerator/contracts';

import { readLvInstagramPosts } from '../notebook/notebookOverviewService.js';
import { loadUserRoles } from '../roles/userRoles.js';

import { getFriendPrefs } from './friendPrefs.js';
import { effectiveLandesverband } from './friendRoles.js';

const LIMIT = 3;

export async function loadLvPosts(userId: string): Promise<FriendLvPostsResponse> {
  const [prefs, roles] = await Promise.all([
    getFriendPrefs(userId, 'social'),
    loadUserRoles(userId),
  ]);
  const lv = effectiveLandesverband(prefs.landesverband, roles);
  if (!lv) {
    const status = prefs.landesverband === 'none' ? 'off' : 'unset';
    return { status, landesverband: null, posts: [] };
  }
  const posts = await readLvInstagramPosts(lv.codes, LIMIT);
  return { status: 'ok', landesverband: lv.name, posts };
}
