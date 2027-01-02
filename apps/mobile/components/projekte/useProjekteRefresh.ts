import { useOwnRecipes } from '../../hooks/agents/useOwnRecipes';
import { useUserGroups } from '../../hooks/useGroups';
import { useNotebookCollections } from '../../hooks/useNotebookCollections';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';

/** A pull on „Projekte“ loads its three areas again. */
export function useProjekteRefresh() {
  const { refetch: refetchGroups } = useUserGroups();
  const { refetch: refetchNotebooks } = useNotebookCollections();
  const { refetch: refetchRecipes } = useOwnRecipes();
  return usePullToRefresh(() =>
    Promise.all([refetchGroups(), refetchNotebooks(), refetchRecipes()])
  );
}
