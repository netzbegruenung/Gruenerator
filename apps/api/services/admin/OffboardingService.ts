/**
 * OffboardingService - Main orchestration for user offboarding
 *
 * Coordinates API client, retry manager, and user deletion/anonymization
 */

import { type OffboardingPreview, type OffboardingPreviewEntry } from '@gruenerator/contracts';

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';

import { GrueneApiClient } from './GrueneApiClient.js';
import { GrueneratorOffboarding } from './GrueneratorOffboarding.js';
import { RetryManager } from './RetryManager.js';

import type {
  GrueneApiConfig,
  OffboardingUser,
  BatchUpdateEntry,
  OffboardingResult,
} from './types.js';

const log = createLogger('OffboardingService');

// Default configuration
export const DEFAULT_CONFIG: GrueneApiConfig = {
  GRUENE_API_BASEURL: env.GRUENE_API_BASEURL ?? 'https://app.gruene.de',
  GRUENE_API_USERNAME: env.GRUENE_API_USERNAME,
  GRUENE_API_PASSWORD: env.GRUENE_API_PASSWORD,
  BATCH_SIZE: 200,
  REQUEST_LIMIT: 1000,
};

export class OffboardingService {
  private apiClient: GrueneApiClient;
  public grueneratorOffboarding: GrueneratorOffboarding;
  private config: GrueneApiConfig;

  constructor(config: GrueneApiConfig = DEFAULT_CONFIG) {
    this.config = config;
    this.apiClient = new GrueneApiClient(config);
    this.grueneratorOffboarding = new GrueneratorOffboarding();
  }

  /**
   * Generator function to fetch all users needing offboarding
   */
  async *fetchOffboardingUsers(): AsyncGenerator<OffboardingUser> {
    let after: string | null = null;

    // A fetch failure must NOT be swallowed: silently breaking here makes a failed
    // Grüne API call indistinguishable from an empty offboarding queue, so the run
    // reports success with zero users processed. Let the error propagate (the client
    // already logs it) so runOffboarding/previewOffboarding fail loudly instead.
    while (true) {
      const response = await this.apiClient.findUsersToOffboard(this.config.REQUEST_LIMIT, after);
      const users = response.data || [];

      for (const user of users) {
        yield user;
      }

      after = response.meta?.cursorNext || null;
      if (!after) {
        break;
      }
    }
  }

  /**
   * Process users in batches
   */
  async *processUserBatches(): AsyncGenerator<BatchUpdateEntry[]> {
    const upserts: BatchUpdateEntry[] = [];

    for await (const user of this.fetchOffboardingUsers()) {
      try {
        const result = await this.grueneratorOffboarding.processUser(user);

        if (result.status === 'failed') {
          log.warn(`User processing failed: ${user.username} - ${result.message}`);
          continue;
        }

        log.info(`User processed: ${user.username} - ${result.status} - ${result.message}`);

        upserts.push({
          id: user.id,
          status: result.status,
        });

        if (upserts.length >= this.config.BATCH_SIZE) {
          yield [...upserts];
          upserts.length = 0; // Clear array
        }
      } catch (error: unknown) {
        log.error(
          `Error processing user ${user.username}:`,
          error instanceof Error ? error.message : String(error)
        );
        break;
      }
    }

    if (upserts.length > 0) {
      yield upserts;
    }
  }

  /**
   * Run the complete offboarding process
   */
  async runOffboarding(): Promise<OffboardingResult> {
    const startTime = Date.now();
    const counts = { deleted: 0, anonymized: 0, not_found: 0, failed: 0 };
    let retriesProcessed = 0;
    let success = true;

    log.info('Starting Grünerator offboarding process');

    try {
      retriesProcessed = await RetryManager.processRetries(this.apiClient);
    } catch (error: unknown) {
      log.error('Retry processing failed:', error instanceof Error ? error.message : String(error));
      success = false;
    }

    for await (const batch of this.processUserBatches()) {
      for (const entry of batch) {
        counts[entry.status] = (counts[entry.status] || 0) + 1;
      }

      try {
        await this.apiClient.batchUpdateOffboardingUsers(batch);
        log.info(`Successfully reported ${batch.length} processed users to API`);
      } catch (error: unknown) {
        log.error(
          'Failed to report processed users to API:',
          error instanceof Error ? error.message : String(error)
        );
        success = false;

        try {
          await RetryManager.saveRetries(batch);
          log.info('Saved failed batch for retry');
        } catch (retryError: unknown) {
          log.error(
            'Failed to save retry data:',
            retryError instanceof Error ? retryError.message : String(retryError)
          );
        }
        break;
      }
    }

    const result: OffboardingResult = {
      success,
      processed: counts.deleted + counts.anonymized + counts.not_found + counts.failed,
      deleted: counts.deleted,
      anonymized: counts.anonymized,
      notFound: counts.not_found,
      failed: counts.failed,
      retriesProcessed,
      durationMs: Date.now() - startTime,
      timestamp: new Date().toISOString(),
    };

    log.info(
      `Offboarding completed in ${result.durationMs}ms: ${result.processed} processed ` +
        `(${result.deleted} deleted, ${result.anonymized} anonymized, ${result.notFound} not found, ${result.failed} failed)`
    );

    return result;
  }

  /**
   * Walk the full offboarding set without changing anything: who the Grüne API
   * lists and which Grünerator account a run would delete. Delete-vs-anonymize
   * cannot be predicted (deletion is tried first), so only found vs not found.
   */
  async previewOffboarding(): Promise<OffboardingPreview> {
    const entries: OffboardingPreviewEntry[] = [];
    let found = 0;
    let notFound = 0;
    let lookupFailed = 0;

    for await (const user of this.fetchOffboardingUsers()) {
      let match: OffboardingPreviewEntry['match'] = null;
      let failed = false;
      try {
        const profile = await this.grueneratorOffboarding.findUserInGruenerator(user);
        if (profile) {
          match = {
            profileId: profile.id,
            email: profile.email ?? null,
            displayName: profile.display_name ?? null,
          };
        }
      } catch (error: unknown) {
        failed = true;
        log.warn(
          `Preview lookup failed for ${user.id}:`,
          error instanceof Error ? error.message : String(error)
        );
      }

      if (failed) lookupFailed += 1;
      else if (match) found += 1;
      else notFound += 1;

      entries.push({
        grueneNetzId: user.id,
        username: user.username ?? null,
        email: user.email ?? null,
        sherpaId: user.sherpa_id ?? null,
        match,
        lookupFailed: failed,
      });
    }

    return { total: entries.length, found, notFound, lookupFailed, entries };
  }

  /**
   * Lightweight liveness probe: a single authenticated fetch against the Grüne API.
   * Throws if the API is unreachable or rejects our credentials, so /status can
   * report real connectivity instead of mere env-var presence — a stale/rejected
   * credential must not surface only later as a run-time 500.
   */
  async probeConnectivity(): Promise<void> {
    await this.apiClient.findUsersToOffboard(1, null);
  }

  /**
   * Validate configuration
   * @throws Error if configuration is invalid
   */
  static validateConfig(config: GrueneApiConfig = DEFAULT_CONFIG): void {
    if (!config.GRUENE_API_BASEURL) {
      throw new Error('Missing required configuration: GRUENE_API_BASEURL');
    }

    // The offboarding endpoints only accept Basic Auth (service name + password).
    if (!config.GRUENE_API_USERNAME || !config.GRUENE_API_PASSWORD) {
      throw new Error(
        'Missing required configuration: GRUENE_API_USERNAME and GRUENE_API_PASSWORD (Basic Auth)'
      );
    }

    // Database validation is handled by ProfileService and PostgresService initialization
  }
}
