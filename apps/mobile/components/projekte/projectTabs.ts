import {
  canStartProjectChat,
  hasAustauschContent,
  projectAreaOf,
  visibleProjectViews,
  type GroupFeedItem,
  type ProjectTab,
} from '@gruenerator/shared/groups';

/** Aufgaben, Widgets und Kontext sind in der App keine Reiter (Board gibt es hier nicht). */
export type AppProjectTab = Exclude<ProjectTab, 'aufgaben' | 'widgets' | 'inhalte'>;

/** Die Reiter, die die App für dieses Projekt zeigt; die Übersicht steht immer da. */
export function appProjectViews(input: {
  group: {
    is_system?: boolean | null;
    archived_at?: string | null;
    austausch_enabled?: boolean | null;
  };
  hasOthers: boolean;
  showChatsTab: boolean;
  items: readonly GroupFeedItem[];
}): AppProjectTab[] {
  const { group, hasOthers, showChatsTab, items } = input;
  return visibleProjectViews({
    showChats: canStartProjectChat(group) && showChatsTab,
    showAustausch:
      group.is_system === true ||
      (group.austausch_enabled !== false && hasOthers) ||
      hasAustauschContent([...items]),
    hasOffice: items.some((item) => projectAreaOf(item) === 'office'),
    hasStudio: items.some((item) => projectAreaOf(item) === 'studio'),
    hasBoard: false,
  }) as AppProjectTab[];
}
