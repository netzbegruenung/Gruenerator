/**
 * QdrantService Indexing Functions
 * Extracted indexing operations for document and content vectors
 */

import { type QdrantClient } from '@qdrant/js-client-rest';

import { embeddingPayload } from '../../../services/document-services/embeddingProvenance.js';
import { offsetPayload } from '../../../services/document-services/offsetPayload.js';
import { structurePayload } from '../../../services/document-services/structurePayload.js';
import { createLogger } from '../../../utils/logger.js';
import { generatePointId } from '../../../utils/validation/index.js';

import { enrichPointsWithBm25 } from './operations/batchOperations.js';
import { chunkToNumericId, stringToNumericId } from './utils.js';

import type {
  IndexResult,
  ChunkData,
  ContentExampleMetadata as ContentExampleMeta,
} from './types.js';

const log = createLogger('QdrantIndexing');

// Extended chunk types for specific use cases
export interface DocumentChunk extends ChunkData {
  chunk_index?: number;
  title?: string;
  filename?: string;
}

export interface GrundsatzChunk extends ChunkData {
  metadata?: {
    content_type?: string;
    page_number?: number;
    title?: string;
    filename?: string;
    source_url?: string;
    primary_category?: string;
    [key: string]: unknown;
  };
}

export interface WebContentChunk {
  embedding: number[];
  text?: string;
  chunk_text?: string;
  token_count?: number;
  tokens?: number;
  /**
   * Die Chunk-Metadaten aus `smartChunkDocument`, aus denen `structurePayload`
   * `heading_path`/`heading`/`chunk_type`/`section_index` zieht. Absichtlich so
   * breit typisiert wie `ChunkData.metadata`: die Aufrufer reichen ihre eigenen
   * Metadaten-Formen durch.
   */
  metadata?: Record<string, unknown> | undefined;
}

export interface WebContentMetadata {
  title?: string;
  primary_category?: string;
  section?: string;
  published_at?: string | null;
  content_hash?: string;
  full_text?: string;
}

export type ContentExampleMetadata = ContentExampleMeta;

export interface SocialMediaIndexMetadata {
  country?: 'DE' | 'AT';
  source_account?: string;
  engagement?: number;
  // Landesverband short code (e.g. 'BE', 'HH'). Set when the post comes
  // from a per-LV account; absent for federal/AT accounts. Used by the
  // per-LV PR agents' lvScope filter on search.
  landesverband?: string;
  // Real post date (ISO-8601); `created_at` is only the indexing time.
  published_at?: string;
  // Post URL (also `example_id`, kept separately for easy payload reads).
  url?: string;
  // 'bundesverband' | 'fraktion' | 'landesverband' | 'person' | 'jugend'
  account_kind?: string;
}

/**
 * Index document chunks with vectors
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name
 * @param documentId - Document identifier
 * @param chunks - Array of chunks with embeddings
 * @param userId - Optional user ID for ownership
 */
export async function indexDocumentChunks(
  client: QdrantClient,
  collectionName: string,
  documentId: string,
  chunks: DocumentChunk[],
  userId: string | null = null
): Promise<IndexResult> {
  try {
    const points = chunks.map((chunk, index) => {
      const chunkIdx = chunk.chunk_index ?? index;
      return {
        id: chunkToNumericId(documentId, chunkIdx),
        vector: chunk.embedding,
        payload: {
          document_id: documentId,
          chunk_index: chunkIdx,
          chunk_text: chunk.text || chunk.chunk_text,
          ...structurePayload(chunk),
          ...embeddingPayload(),
          ...offsetPayload(chunk),
          token_count: chunk.token_count || chunk.tokens,
          user_id: userId,
          title: chunk.title || chunk.metadata?.title || null,
          filename: chunk.filename || chunk.metadata?.filename || null,
          metadata: chunk.metadata || {},
          created_at: new Date().toISOString(),
        },
      };
    });

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, points),
    });

    log.debug(`Indexed ${chunks.length} chunks for document ${documentId}`);
    return { success: true, chunks: chunks.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index document chunks: ${message}`);
    throw new Error(`Vector indexing failed: ${message}`);
  }
}

/**
 * Index grundsatz document chunks
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name
 * @param documentId - Document identifier
 * @param chunks - Array of grundsatz chunks with embeddings
 */
export async function indexGrundsatzChunks(
  client: QdrantClient,
  collectionName: string,
  documentId: string,
  chunks: GrundsatzChunk[],
  sourceUrl?: string
): Promise<IndexResult> {
  try {
    const points = chunks.map((chunk, index) => {
      return {
        id: chunkToNumericId(documentId, index),
        vector: chunk.embedding,
        payload: {
          document_id: documentId,
          chunk_index: index,
          chunk_text: chunk.text || chunk.chunk_text,
          ...structurePayload(chunk),
          ...embeddingPayload(),
          ...offsetPayload(chunk),
          token_count: chunk.token_count || chunk.tokens,
          content_type: chunk.metadata?.content_type,
          page_number:
            typeof chunk.metadata?.page_number === 'number'
              ? chunk.metadata.page_number
              : index + 1,
          title: chunk.metadata?.title || 'Grundsatzprogramm',
          filename: chunk.metadata?.filename || '',
          source_url: sourceUrl || chunk.metadata?.source_url || null,
          primary_category: chunk.metadata?.primary_category || null,
          metadata: chunk.metadata || {},
          document_type: 'grundsatz',
          indexed_at: new Date().toISOString(),
        },
      };
    });

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, points),
    });

    log.debug(`Indexed ${chunks.length} grundsatz chunks for document ${documentId}`);
    return { success: true, chunks: chunks.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index grundsatz chunks: ${message}`);
    throw new Error(`Grundsatz vector indexing failed: ${message}`);
  }
}

/**
 * Index bundestag content chunks
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name
 * @param url - Source URL
 * @param chunks - Processed chunks with embeddings
 * @param metadata - Page metadata (title, primary_category, published_at, content_hash)
 */
export async function indexBundestagContent(
  client: QdrantClient,
  collectionName: string,
  url: string,
  chunks: WebContentChunk[],
  metadata: WebContentMetadata = {}
): Promise<IndexResult> {
  try {
    const points = chunks.map((chunk, index) => ({
      id: chunkToNumericId(url, index),
      vector: chunk.embedding,
      payload: {
        source_url: url,
        chunk_index: index,
        chunk_text: chunk.text || chunk.chunk_text,
        ...structurePayload(chunk),
        ...embeddingPayload(),
        ...offsetPayload(chunk),
        token_count: chunk.token_count || chunk.tokens,
        title: metadata.title || null,
        primary_category: metadata.primary_category || metadata.section || null,
        published_at: metadata.published_at || null,
        content_hash: metadata.content_hash || null,
        country: 'DE',
        indexed_at: new Date().toISOString(),
        ...(index === 0 && metadata.full_text ? { full_text: metadata.full_text } : {}),
      },
    }));

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, points),
    });

    log.debug(`Indexed ${chunks.length} chunks for bundestag URL: ${url}`);
    return { success: true, chunks: chunks.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index bundestag content: ${message}`);
    throw new Error(`Bundestag indexing failed: ${message}`);
  }
}

/**
 * Index gruene.de content chunks
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name
 * @param url - Source URL
 * @param chunks - Processed chunks with embeddings
 * @param metadata - Page metadata (title, primary_category, published_at, content_hash)
 */
export async function indexGrueneDeContent(
  client: QdrantClient,
  collectionName: string,
  url: string,
  chunks: WebContentChunk[],
  metadata: WebContentMetadata = {}
): Promise<IndexResult> {
  try {
    const points = chunks.map((chunk, index) => ({
      id: chunkToNumericId(url, index),
      vector: chunk.embedding,
      payload: {
        source_url: url,
        chunk_index: index,
        chunk_text: chunk.text || chunk.chunk_text,
        ...structurePayload(chunk),
        ...embeddingPayload(),
        ...offsetPayload(chunk),
        token_count: chunk.token_count || chunk.tokens,
        title: metadata.title || null,
        primary_category: metadata.primary_category || metadata.section || null,
        published_at: metadata.published_at || null,
        content_hash: metadata.content_hash || null,
        country: 'DE',
        indexed_at: new Date().toISOString(),
        ...(index === 0 && metadata.full_text ? { full_text: metadata.full_text } : {}),
      },
    }));

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, points),
    });

    log.debug(`Indexed ${chunks.length} chunks for gruene.de URL: ${url}`);
    return { success: true, chunks: chunks.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index gruene.de content: ${message}`);
    throw new Error(`gruene.de indexing failed: ${message}`);
  }
}

/**
 * Index gruene.at content chunks
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name
 * @param url - Source URL
 * @param chunks - Processed chunks with embeddings
 * @param metadata - Page metadata (title, primary_category, published_at, content_hash)
 */
export async function indexGrueneAtContent(
  client: QdrantClient,
  collectionName: string,
  url: string,
  chunks: WebContentChunk[],
  metadata: WebContentMetadata = {}
): Promise<IndexResult> {
  try {
    const points = chunks.map((chunk, index) => ({
      id: chunkToNumericId(url, index),
      vector: chunk.embedding,
      payload: {
        source_url: url,
        chunk_index: index,
        chunk_text: chunk.text || chunk.chunk_text,
        ...structurePayload(chunk),
        ...embeddingPayload(),
        ...offsetPayload(chunk),
        token_count: chunk.token_count || chunk.tokens,
        title: metadata.title || null,
        primary_category: metadata.primary_category || metadata.section || null,
        published_at: metadata.published_at || null,
        content_hash: metadata.content_hash || null,
        country: 'AT',
        indexed_at: new Date().toISOString(),
        ...(index === 0 && metadata.full_text ? { full_text: metadata.full_text } : {}),
      },
    }));

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, points),
    });

    log.debug(`Indexed ${chunks.length} chunks for gruene.at URL: ${url}`);
    return { success: true, chunks: chunks.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index gruene.at content: ${message}`);
    throw new Error(`gruene.at indexing failed: ${message}`);
  }
}

/**
 * Index content example
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name
 * @param exampleId - Unique example identifier
 * @param embedding - Vector embedding
 * @param metadata - Content example metadata
 */
export async function indexContentExample(
  client: QdrantClient,
  collectionName: string,
  exampleId: string,
  embedding: number[],
  metadata: ContentExampleMetadata
): Promise<{ success: boolean }> {
  try {
    const point = {
      id: stringToNumericId(exampleId),
      vector: embedding,
      payload: {
        example_id: exampleId,
        type: metadata.type,
        title: metadata.title,
        content: metadata.content,
        categories: metadata.categories || [],
        tags: metadata.tags || [],
        description: metadata.description,
        content_data: metadata.content_data,
        metadata: metadata.metadata || {},
        created_at: metadata.created_at || new Date().toISOString(),
      },
    };

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, [point]),
    });

    log.debug(`Indexed content example ${exampleId}`);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index content example: ${message}`);
    throw new Error(`Content example indexing failed: ${message}`);
  }
}

/**
 * Index social media example (Facebook or Instagram) with multitenancy
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name
 * @param exampleId - Unique example identifier
 * @param embedding - 1024-dim embedding vector
 * @param content - Post content/caption
 * @param platform - 'facebook' or 'instagram'
 * @param metadata - Optional metadata (country, source_account, engagement)
 */
export async function indexSocialMediaExample(
  client: QdrantClient,
  collectionName: string,
  exampleId: string,
  embedding: number[],
  content: string,
  platform: 'facebook' | 'instagram',
  metadata: SocialMediaIndexMetadata = {}
): Promise<{ success: boolean }> {
  try {
    const payload: Record<string, unknown> = {
      example_id: exampleId,
      platform: platform,
      content: content,
      created_at: new Date().toISOString(),
    };

    // Add optional metadata fields if provided
    if (metadata.country) {
      payload.country = metadata.country; // 'DE' or 'AT'
    }
    if (metadata.source_account) {
      payload.source_account = metadata.source_account;
    }
    if (metadata.engagement) {
      payload.engagement = metadata.engagement;
    }
    if (metadata.landesverband) {
      payload.landesverband = metadata.landesverband;
    }
    if (metadata.published_at) {
      payload.published_at = metadata.published_at;
    }
    if (metadata.url) {
      payload.url = metadata.url;
    }
    if (metadata.account_kind) {
      payload.account_kind = metadata.account_kind;
    }

    const point = {
      id: stringToNumericId(exampleId),
      vector: embedding,
      payload: payload,
    };

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, [point]),
    });

    const countryInfo = metadata.country ? ` (${metadata.country})` : '';
    log.debug(`Indexed ${platform} example ${exampleId}${countryInfo}`);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index ${platform} example: ${message}`);
    throw new Error(`${platform} example indexing failed: ${message}`);
  }
}

export interface UserTemplateIndexPayload {
  user_id?: string | null;
  template_type?: string;
  status?: string;
  is_private?: boolean;
  tags?: string[];
  title?: string;
}

/**
 * Index a single user template (Vorlage) point. One point per template, keyed
 * on a stable hash of the template id so re-indexing on edit/approve overwrites
 * in place. The caller supplies the pre-computed embedding (title + description
 * + tags). Payload fields back the later filtered semantic search.
 * @param client - Qdrant client instance
 * @param collectionName - Target collection name ('user_templates')
 * @param templateId - user_templates.id (UUID)
 * @param embedding - 1024-dim embedding vector
 * @param payload - Filterable metadata (owner, type, status, visibility, tags)
 */
export async function indexUserTemplate(
  client: QdrantClient,
  collectionName: string,
  templateId: string,
  embedding: number[],
  payload: UserTemplateIndexPayload
): Promise<{ success: boolean }> {
  try {
    const point = {
      id: generatePointId('template', templateId, 0),
      vector: embedding,
      payload: {
        template_id: templateId,
        user_id: payload.user_id ?? null,
        template_type: payload.template_type ?? 'template',
        status: payload.status ?? 'published',
        is_private: payload.is_private ?? false,
        tags: payload.tags ?? [],
        title: payload.title ?? '',
        indexed_at: new Date().toISOString(),
      },
    };

    await client.upsert(collectionName, {
      points: await enrichPointsWithBm25(client, collectionName, [point]),
    });

    log.debug(`Indexed user template ${templateId}`);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error(`Failed to index user template: ${message}`);
    throw new Error(`User template indexing failed: ${message}`);
  }
}

/**
 * Delete a user template's vector by payload filter (template_id).
 */
export async function deleteUserTemplateVectors(
  client: QdrantClient,
  collectionName: string,
  templateId: string
): Promise<{ success: boolean }> {
  try {
    await client.delete(collectionName, {
      filter: { must: [{ key: 'template_id', match: { value: templateId } }] },
    });

    log.debug(`Deleted vectors for user template ${templateId}`);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.warn(`Failed to delete user template vectors: ${message}`);
    return { success: false };
  }
}
