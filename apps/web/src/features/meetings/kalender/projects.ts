import { type GroupSummary, useUserGroups } from '@gruenerator/shared/groups';

/** A number from 1 to `count`, from the id so it never changes. */
function slot(id: string, count: number): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (hash % count) + 1;
}

/** One of the `--calendar-project-*` tokens of index.css. */
export const projectColor = (id: string): string => `var(--calendar-project-${slot(id, 6)})`;

/** One of the `--calendar-subscription-*` tokens of index.css. */
export const subscriptionColor = (id: string): string =>
  `var(--calendar-subscription-${slot(id, 4)})`;

/**
 * The projects that have a calendar in „Termine“: not the system project, and in the lists
 * not the archived ones. `all` also has those, for the name of a page that is opened anyway.
 */
export function useCalendarProjects(enabled = true) {
  const query = useUserGroups({ enabled });
  const all: GroupSummary[] = (query.data ?? []).filter((group) => !group.is_system);
  const listed = all
    .filter((group) => !group.archived_at)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return { query, all, listed };
}
