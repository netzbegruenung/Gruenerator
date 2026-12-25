import { type IoniconsIconName } from '@react-native-vector-icons/ionicons';

import type { GroupFeedKind } from '@gruenerator/shared/groups';

export const FEED_KIND_ICONS: Record<GroupFeedKind, IoniconsIconName> = {
  post: 'chatbox-ellipses-outline',
  'sharepic-template': 'image-outline',
  sharepic: 'image-outline',
  doc: 'document-text-outline',
  sheet: 'grid-outline',
  pres: 'easel-outline',
  board: 'grid-outline',
  generator: 'sparkles-outline',
  agent: 'chatbubbles-outline',
  recipe: 'document-text-outline',
  notebook: 'book-outline',
  text: 'reader-outline',
  template: 'albums-outline',
  document: 'folder-outline',
  pdf: 'document-outline',
  video: 'videocam-outline',
  'schedule-poll': 'calendar-outline',
};
