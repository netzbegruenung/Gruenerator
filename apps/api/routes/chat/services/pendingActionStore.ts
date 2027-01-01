import { createLogger } from '../../../utils/logger.js';
import { parseJSON } from '../../../utils/parseJSON.js';
import redisClient from '../../../utils/redis/client.js';

import type { PendingAction } from '../../../agents/langgraph/ChatGraph/types.js';
import type { PersistedConfirmAction } from '@gruenerator/contracts';

const log = createLogger('PendingActionStore');

const TTL_SECONDS = 5 * 60; // 5 minutes
const REDIS_PREFIX = 'pending_action:';

/**
 * How long one execution may hold the claim. Long enough for the slowest
 * action (document generation + Yjs write), short enough that a process that
 * dies mid-execution does not wedge the card for the rest of the TTL.
 */
const CLAIM_TTL_SECONDS = 120;

/** Longer than any answer streams: a card can be decided before its message is saved. */
const DECISION_TTL_SECONDS = 30 * 60;

export type ConfirmDecision = Pick<PersistedConfirmAction, 'status' | 'resultUrl'>;

function key(threadId: string, actionId: string): string {
  return `${REDIS_PREFIX}${threadId}:${actionId}`;
}

function claimKey(threadId: string, actionId: string): string {
  return `${key(threadId, actionId)}:claim`;
}

function decisionKey(threadId: string, actionId: string): string {
  return `${key(threadId, actionId)}:decision`;
}

export const pendingActionStore = {
  async store(action: PendingAction, ttlSeconds = TTL_SECONDS): Promise<void> {
    try {
      await redisClient.setEx(
        key(action.threadId, action.actionId),
        ttlSeconds,
        JSON.stringify(action)
      );
      log.info(
        `Stored pending action ${action.actionId} (${action.type}) for thread ${action.threadId}`
      );
    } catch (err) {
      log.error(`Failed to store pending action ${action.actionId}:`, err);
    }
  },

  async get(threadId: string, actionId: string): Promise<PendingAction | null> {
    try {
      const raw = await redisClient.get(key(threadId, actionId));
      if (!raw) return null;
      return parseJSON<PendingAction>(raw);
    } catch (err) {
      log.error(`Failed to get pending action ${actionId}:`, err);
      return null;
    }
  },

  /**
   * Wie `get`, aber wirft bei Redis-Fehlern statt `null` zu liefern. Der
   * Lesepfad (messagesController) muss einen Store-Ausfall von einem
   * abgelaufenen Eintrag unterscheiden können — sonst stempelt er bei einem
   * kurzen Redis-Aussetzer lebende Karten fälschlich als „abgelaufen" (#6838).
   */
  async getStrict(threadId: string, actionId: string): Promise<PendingAction | null> {
    const raw = await redisClient.get(key(threadId, actionId));
    if (!raw) return null;
    return parseJSON<PendingAction>(raw);
  },

  /**
   * Take exclusive ownership of an action before executing it. Returns false
   * when someone else already holds it.
   *
   * The action row itself cannot be the lock: it must survive a failed
   * execution so the card's "erneut versuchen" still has something to retry.
   * That leaves a window between reading the action and finishing the side
   * effect in which a second confirm — another tab, another device, a double
   * tap — would execute the same action again, and most action types have no
   * dedupe of their own (`share_doc` does; `save_as_doc` would simply create a
   * second document). SET NX is the atomic claim that closes it.
   */
  async claim(threadId: string, actionId: string): Promise<boolean> {
    try {
      // `condition`/`expiration` is the current option shape in redis 6; the
      // flat `{ NX, EX }` that older lock sites here use (McpOAuthService,
      // ChatMemoryService) is marked @deprecated in the client's own types.
      // Both compile to the same command — `SET <key> 1 EX 120 NX`.
      const res = await redisClient.set(claimKey(threadId, actionId), '1', {
        condition: 'NX',
        expiration: { type: 'EX', value: CLAIM_TTL_SECONDS },
      });
      return res === 'OK';
    } catch (err) {
      // Fail closed: without a working claim we cannot promise single
      // execution, and refusing is the recoverable half of that trade.
      log.error(`Failed to claim pending action ${actionId}:`, err);
      return false;
    }
  },

  /**
   * Remember a decision outside the message row: a tool card is clickable while
   * its answer still streams, so the row to update may not exist yet.
   * `persistedConfirmCards` reads it when the message is saved (#6838).
   */
  async storeDecision(
    threadId: string,
    actionId: string,
    decision: ConfirmDecision
  ): Promise<void> {
    await redisClient.setEx(
      decisionKey(threadId, actionId),
      DECISION_TTL_SECONDS,
      JSON.stringify(decision)
    );
  },

  async getDecision(threadId: string, actionId: string): Promise<ConfirmDecision | null> {
    try {
      const raw = await redisClient.get(decisionKey(threadId, actionId));
      return raw ? parseJSON<ConfirmDecision>(raw) : null;
    } catch (err) {
      log.error(`Failed to get decision of action ${actionId}:`, err);
      return null;
    }
  },

  /** Hand the action back after a failed execution so a retry can claim it. */
  async releaseClaim(threadId: string, actionId: string): Promise<void> {
    try {
      await redisClient.del(claimKey(threadId, actionId));
    } catch (err) {
      log.error(`Failed to release claim for pending action ${actionId}:`, err);
    }
  },

  async delete(threadId: string, actionId: string): Promise<void> {
    try {
      await redisClient.del([key(threadId, actionId), claimKey(threadId, actionId)]);
    } catch (err) {
      log.error(`Failed to delete pending action ${actionId}:`, err);
    }
  },
};
