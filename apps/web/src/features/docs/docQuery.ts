import { type Document } from '@gruenerator/docs';
import { type QueryClient, queryOptions } from '@tanstack/react-query';

import { platformFetch } from '../../utils/platformFetch';

import { webAppDocsAdapter } from './docsAdapter';
import { loadCollabDocRoute, loadOfficeEditor } from './officeEditors';

/** The document behind `/office/:id`; `null` when it is missing or not shared with this person. */
export const documentQueryOptions = (id: string | undefined) =>
  queryOptions<Document | null>({
    queryKey: ['document', id],
    queryFn: async () => {
      const res = await platformFetch(`${webAppDocsAdapter.getApiBaseUrl()}/docs/resolve/${id}`, {
        credentials: 'include',
      });
      if (!res.ok) return null;
      return (await res.json()) as Document;
    },
    enabled: !!id,
    retry: false,
    staleTime: 30_000,
  });

/**
 * A direct visit to `/office/:id` (every open in the app): fetch the document and the editor's
 * code while the app still boots, instead of one after the other once the route has mounted.
 */
export async function prefetchOfficeDocument(queryClient: QueryClient, id: string) {
  // Only a head start: whatever fails here fails again where it is needed, with an error screen.
  try {
    const [document] = await Promise.all([
      queryClient.fetchQuery(documentQueryOptions(id)),
      loadCollabDocRoute(),
    ]);
    if (document) await loadOfficeEditor(document.document_subtype);
  } catch {
    // See above.
  }
}
