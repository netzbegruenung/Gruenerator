import { type BoardPreview } from '@gruenerator/contracts';
import { getGlobalApiClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';

import { DEV_FIXTURES_ENABLED, DEV_RECENT_ACTIVITY } from '../services/devFixtures';
import { openUrl } from '../services/share';
import { WEB_ORIGIN } from '../services/webOrigin';

export type RecentItemType =
  'doc' | 'board' | 'image' | 'video' | 'presentation' | 'canvas' | 'site';

export interface RecentItem {
  id: string;
  title: string;
  date: string;
  type: RecentItemType;
  href: string;
  thumbnailUrl?: string;
  /** BlurHash from the share's `image_metadata`, drawn while the tile loads. */
  blurhash?: string;
  content?: string;
  documentType?: string;
  boardType?: 'kanban' | 'whiteboard';
  /** Kanban columns / whiteboard notes, written by Hocuspocus on every store. */
  preview?: BoardPreview;
  creatorName?: string;
  accessType?: string;
  /** What the item is, ahead of the date on its card („Story“, „Karussell · 3 Seiten“). */
  kindLabel?: string;
  /** Images that reopen in a native editor instead of the viewer. */
  editor?: 'profilbild';
}

const fetchRecentActivity = async (): Promise<RecentItem[]> => {
  if (DEV_FIXTURES_ENABLED) return DEV_RECENT_ACTIVITY;
  const res = await getGlobalApiClient().get<{ items?: RecentItem[] }>('/recent-activity', {
    params: { limit: 12 },
  });
  return res.data?.items ?? [];
};

/**
 * The `/recent-activity` feed — docs, boards, images, reels and canvases in one
 * list. Shared by the start page's "Zuletzt" strip and the Studio tab's media
 * sections; one query key means the second consumer reads the first one's cache
 * instead of refetching.
 */
export function useRecentActivity(): { items: RecentItem[]; isLoading: boolean } {
  const { data = [], isLoading } = useQuery({
    queryKey: ['recent-activity'],
    queryFn: fetchRecentActivity,
    staleTime: 30_000,
  });
  return { items: data, isLoading };
}

/**
 * Opens a recent item where mobile can actually render it: docs in the native
 * editor, canvases in the read-only viewer, image shares in the in-app viewer
 * (which downloads, previews and offers save/share), reels in the native
 * subtitle editor. Everything else has no native surface yet and opens on the
 * web.
 */
export function useOpenRecentItem(): (item: RecentItem) => void {
  const router = useRouter();

  return useCallback(
    (item: RecentItem) => {
      if (item.type === 'doc') {
        router.push({ pathname: '/(fullscreen)/doc-editor', params: { id: item.id } } as Href);
        return;
      }
      // Canvases have a native read-only viewer — the one the Arbeiten list
      // already pushes to. Without this branch a sharepic opened in the browser.
      if (item.type === 'canvas') {
        router.push({
          pathname: '/(fullscreen)/canvas-viewer',
          params: { id: item.id, title: item.title || 'Unbenannt' },
        } as Href);
        return;
      }
      // `item.id` is the share_token for image shares. A saved Profilbild reopens
      // in its editor with the state it was exported with.
      if (item.type === 'image' && item.editor === 'profilbild') {
        router.push({ pathname: '/(focused)/profilbild', params: { share: item.id } } as Href);
        return;
      }
      if (item.type === 'image') {
        router.push({
          pathname: '/(fullscreen)/pushed-content',
          params: { shareToken: item.id, mediaType: 'image', title: item.title },
        } as Href);
        return;
      }
      // Reels open in the native subtitle editor, the same one the reel tool
      // pushes to. Only the id travels — the editor fetches the project itself.
      if (item.type === 'video') {
        router.push({
          pathname: '/(fullscreen)/subtitle-editor',
          params: { projectId: item.id },
        } as Href);
        return;
      }
      void openUrl(`${WEB_ORIGIN}${item.href}`);
    },
    [router]
  );
}
