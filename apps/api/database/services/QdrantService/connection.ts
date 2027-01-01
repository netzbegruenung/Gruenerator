/**
 * QdrantService Connection Management
 * Extracted connection functions for Qdrant vector database
 */

import { QdrantClient } from '@qdrant/js-client-rest';

import { type Env } from '../../../config/env.js';
import { createLogger } from '../../../utils/logger.js';

const logger = createLogger('QdrantConnection');

/**
 * Ein Qdrant-Ziel: Adresse plus Zugangsdaten
 */
export interface QdrantTarget {
  url: string;
  apiKey: string;
  basicAuthUsername: string | null;
  basicAuthPassword: string | null;
}

export interface QdrantTargets {
  instance: QdrantTarget;
  /** null heisst: Inhalte liegen auf demselben Server wie die Instanzdaten */
  content: QdrantTarget | null;
  contentReadOnly: boolean;
}

export type QdrantTargetEnv = Pick<
  Env,
  | 'QDRANT_URL'
  | 'QDRANT_API_KEY'
  | 'QDRANT_BASIC_AUTH_USERNAME'
  | 'QDRANT_BASIC_AUTH_PASSWORD'
  | 'QDRANT_CONTENT_URL'
  | 'QDRANT_CONTENT_API_KEY'
  | 'QDRANT_CONTENT_BASIC_AUTH_USERNAME'
  | 'QDRANT_CONTENT_BASIC_AUTH_PASSWORD'
  | 'QDRANT_CONTENT_READ_ONLY'
>;

/**
 * Liest Instanz- und Content-Ziel aus der Env.
 * Ohne QDRANT_CONTENT_URL ist content null und QDRANT_CONTENT_READ_ONLY wirkungslos.
 */
export function readQdrantTargets(source: QdrantTargetEnv): QdrantTargets {
  const apiKey = source.QDRANT_API_KEY;
  const url = source.QDRANT_URL;

  if (!apiKey || apiKey.trim() === '') {
    throw new Error('QDRANT_API_KEY environment variable is required but not set or empty');
  }
  if (!url) {
    throw new Error('QDRANT_URL environment variable is required but not set');
  }

  const instance: QdrantTarget = {
    url,
    apiKey,
    basicAuthUsername: source.QDRANT_BASIC_AUTH_USERNAME || null,
    basicAuthPassword: source.QDRANT_BASIC_AUTH_PASSWORD || null,
  };

  if (!source.QDRANT_CONTENT_URL) {
    return { instance, content: null, contentReadOnly: false };
  }

  const contentKey = source.QDRANT_CONTENT_API_KEY;
  if (!contentKey || contentKey.trim() === '') {
    throw new Error(
      'QDRANT_CONTENT_API_KEY environment variable is required when QDRANT_CONTENT_URL is set'
    );
  }

  return {
    instance,
    content: {
      url: source.QDRANT_CONTENT_URL,
      apiKey: contentKey,
      basicAuthUsername: source.QDRANT_CONTENT_BASIC_AUTH_USERNAME || null,
      basicAuthPassword: source.QDRANT_CONTENT_BASIC_AUTH_PASSWORD || null,
    },
    contentReadOnly: source.QDRANT_CONTENT_READ_ONLY,
  };
}

/**
 * Creates a QdrantClient for one target (the only client factory)
 * @param target - Address and credentials of the Qdrant server
 * @returns Configured QdrantClient instance
 */
export function createQdrantClient(target: QdrantTarget): QdrantClient {
  const { url, apiKey, basicAuthUsername, basicAuthPassword } = target;

  if (!apiKey || apiKey.trim() === '') {
    throw new Error('QDRANT_API_KEY is required but not set or empty');
  }

  logger.debug(`Creating Qdrant client for ${url}`);

  const headers: Record<string, string> = {};
  if (basicAuthUsername && basicAuthPassword) {
    const basicAuth = Buffer.from(`${basicAuthUsername}:${basicAuthPassword}`).toString('base64');
    headers['Authorization'] = `Basic ${basicAuth}`;
  }

  // Use host/port approach for HTTPS support due to Qdrant client URL parsing bug
  if (url.startsWith('https://')) {
    const parsedUrl = new URL(url);
    const port = parsedUrl.port ? parseInt(parsedUrl.port) : 443;

    // Extract path as prefix if it exists (e.g., /qdrant/)
    const basePath =
      parsedUrl.pathname && parsedUrl.pathname !== '/' ? parsedUrl.pathname : undefined;

    return new QdrantClient({
      host: parsedUrl.hostname,
      port: port,
      https: true,
      apiKey: apiKey,
      timeout: 60000,
      checkCompatibility: false,
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      ...(basePath ? { prefix: basePath } : {}),
    });
  }

  return new QdrantClient({
    url: url,
    apiKey: apiKey,
    https: false,
    timeout: 60000,
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  });
}

/**
 * Tests connection to Qdrant by fetching collections
 * @param client - QdrantClient instance to test
 * @returns Promise resolving to true if connection succeeds
 * @throws Error if connection fails
 */
export async function testConnection(client: QdrantClient): Promise<boolean> {
  try {
    await client.getCollections();
    return true;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Qdrant connection failed: ${errorMessage}`);
  }
}
