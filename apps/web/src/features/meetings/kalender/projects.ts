import { type GroupSummary, useUserGroups } from '@gruenerator/shared/groups';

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
