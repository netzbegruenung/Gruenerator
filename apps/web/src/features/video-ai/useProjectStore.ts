/**
 * The page's project in the query cache, and what every change to its cut
 * shares: changes run one after another (`scope`), each on the version the one
 * before left behind. So a caption saved while a correction still runs waits
 * for it instead of failing on an outdated `baseVersion`.
 */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { useQueryClient } from '@tanstack/react-query';

import { projectsQueryKey } from './videoAiApi';

const isProject = (data: unknown, id: string): data is VideoAiProjectDto =>
  typeof data === 'object' && data !== null && 'id' in data && data.id === id;

export function useProjectStore(project: VideoAiProjectDto) {
  const queryClient = useQueryClient();
  // By id, not by key: the page is reachable under the slug suffix and under the
  // raw uuid (links between a long video and its clips), and each is its own key.
  const filters = { queryKey: projectsQueryKey };
  return {
    scope: { id: `video-ai-change-${project.id}` },
    store: (next: VideoAiProjectDto) => {
      queryClient.setQueriesData<unknown>(filters, (old: unknown) =>
        isProject(old, next.id) ? next : old
      );
    },
    baseVersion: () =>
      queryClient
        .getQueriesData<unknown>(filters)
        .map(([, data]) => data)
        .find((data) => isProject(data, project.id))?.version ??
      project.version ??
      1,
    refetch: () => queryClient.invalidateQueries(filters),
  };
}
