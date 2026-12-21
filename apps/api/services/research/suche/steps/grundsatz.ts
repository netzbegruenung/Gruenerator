/**
 * The party's own position for `/suche`'s deep mode: the three best passages
 * from the Grundsatz documents (internal Qdrant), beside the open web.
 */

import { createLogger } from '../../../../utils/logger.js';
import { DocumentSearchService } from '../../../document-services/DocumentSearchService/index.js';

import type { ChatSearchResult } from '../types.js';

const log = createLogger('Suche:Grundsatz');

const documentSearchService = new DocumentSearchService();

/** Never throws: a failed Grundsatz search leaves the web sources standing. */
export async function searchGrundsatz(query: string): Promise<ChatSearchResult[]> {
  try {
    const { results } = await documentSearchService.search({
      query,
      userId: 'deep-research',
      filters: { searchCollection: 'grundsatz_documents' },
      options: { limit: 3, mode: 'hybrid' },
    });
    return (results ?? []).map((r) => ({
      source: 'gruenerator:grundsatz',
      title: r.title ?? r.document_id,
      content: r.relevant_content ?? '',
      url: r.source_url || '',
      relevance: 0.9,
    }));
  } catch (error) {
    log.warn(`[Grundsatz] Search failed: ${error instanceof Error ? error.message : error}`);
    return [];
  }
}
