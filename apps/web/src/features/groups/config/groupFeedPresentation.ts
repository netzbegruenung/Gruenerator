import { getAgentSlug } from '@gruenerator/shared/agents';
import {
  feedItemDisplayKind,
  type GroupFeedItem,
  type GroupFeedKind,
} from '@gruenerator/shared/groups';
import {
  PiBookOpen,
  PiCalendarCheck,
  PiChatText,
  PiFile,
  PiFilePdf,
  PiFileText,
  PiNotebook,
  PiImage,
  PiPresentation,
  PiRobot,
  PiSparkle,
  PiSquaresFour,
  PiTable,
  PiTextAa,
  PiVideoCamera,
} from 'react-icons/pi';

import type { IconType } from 'react-icons';

export const FEED_KIND_ICONS: Record<GroupFeedKind, IconType> = {
  post: PiChatText,
  'sharepic-template': PiImage,
  sharepic: PiImage,
  doc: PiFileText,
  sheet: PiTable,
  pres: PiPresentation,
  board: PiSquaresFour,
  generator: PiSparkle,
  agent: PiRobot,
  recipe: PiNotebook,
  notebook: PiBookOpen,
  text: PiTextAa,
  template: PiFile,
  document: PiFile,
  pdf: PiFilePdf,
  video: PiVideoCamera,
  'schedule-poll': PiCalendarCheck,
};

/** Icon der Anzeige-Art: eine Folien-Präsentation trägt das Präsentations-, nicht das Sharepic-Icon. */
export function feedItemIcon(item: GroupFeedItem): IconType {
  return FEED_KIND_ICONS[feedItemDisplayKind(item)];
}

/**
 * Wohin „Öffnen" führt; `null` = kein Ziel (Sharepic-Vorlagen werden geklont,
 * Beiträge stehen ganz im Feed).
 */
export function feedItemHref(item: GroupFeedItem): string | null {
  switch (item.kind) {
    case 'sharepic':
      return `/studio/canvas/${item.id}`;
    case 'doc':
    case 'sheet':
    case 'pres':
    case 'pdf':
      return `/office/${item.id}`;
    case 'video':
      return `/studio/videoeditor/${item.slug ?? item.id}`;
    case 'board':
      return `/boards/${item.id}`;
    case 'generator':
      return `/gruenerator/${item.slug ?? item.id}`;
    case 'notebook':
      return `/notebook/${item.id}`;
    case 'agent':
      return `/agentura/agent/${getAgentSlug(item.slug ?? item.id)}`;
    case 'recipe':
      return item.slug ? `/agentura/rezept/${encodeURIComponent(item.slug)}` : null;
    case 'schedule-poll':
      return item.slug ? `/termine/${item.slug}` : null;
    case 'document':
      return `/documents/${item.id}`;
    case 'post':
    case 'sharepic-template':
    case 'text':
    case 'template':
      return null;
  }
}
