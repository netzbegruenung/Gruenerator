/**
 * GrueneApiClient - API communication with Grüne platform
 *
 * API calls for offboarding operations, authenticated via HTTP Basic Auth
 * (service name + password)
 */

import axios, { type AxiosInstance } from 'axios';

import { createLogger } from '../../utils/logger.js';

import type { GrueneApiConfig, OffboardingUsersResponse, BatchUpdateEntry } from './types.js';

const log = createLogger('GrueneApiClient');

export class GrueneApiClient {
  private client: AxiosInstance;

  constructor(config: GrueneApiConfig) {
    // The offboarding endpoints authenticate the consuming service by its name
    // (e.g. "gruenerator") and password via HTTP Basic Auth, not via x-api-key.
    this.client = axios.create({
      baseURL: config.GRUENE_API_BASEURL,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
      auth: {
        username: config.GRUENE_API_USERNAME ?? '',
        password: config.GRUENE_API_PASSWORD ?? '',
      },
    });
  }

  /**
   * Fetch users that need offboarding
   * @param limit - Maximum number of users to fetch
   * @param after - Cursor for pagination
   * @returns Response with users and pagination metadata
   */
  async findUsersToOffboard(
    limit: number = 1000,
    after: string | null = null
  ): Promise<OffboardingUsersResponse> {
    try {
      const response = await this.client.get<OffboardingUsersResponse>(
        '/v1/offboarding/users/self',
        {
          params: { limit, after },
        }
      );
      return response.data;
    } catch (error: unknown) {
      log.error(
        'Failed to fetch users from Grüne API:',
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Report batch of processed users back to API
   * @param upserts - Array of user processing results
   * @returns API response
   */
  async batchUpdateOffboardingUsers(upserts: BatchUpdateEntry[]): Promise<unknown> {
    try {
      const response = await this.client.post('/v1/offboarding/users/self/batch', {
        upsert: upserts,
      });
      return response.data;
    } catch (error: unknown) {
      log.error(
        'Failed to report processed users to Grüne API:',
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }
}
