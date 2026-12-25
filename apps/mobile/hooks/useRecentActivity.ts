import { type BoardPreview } from '@gruenerator/contracts';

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
