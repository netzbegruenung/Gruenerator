/**
 * Hands an answer from the request that brings it to the turn that waits for it.
 * Redis, because the two usually run on different cluster workers. The key
 * carries who was asked: nobody else can answer.
 */
import {
  mcpElicitationAnswerBodySchema,
  mcpElicitationSchema,
  type McpElicitation,
  type McpElicitationAnswer,
} from '@gruenerator/contracts';
import { z } from 'zod';

import redisClient from '../../utils/redis/client.js';
import { withTimeout } from '../../utils/withTimeout.js';

const REDIS_TIMEOUT_MS = 1_000;
/** An answer lives until the waiting turn picks it up, a poll later. */
const ANSWER_TTL_MS = 30_000;

const openSchema = z.object({ userId: z.string(), question: mcpElicitationSchema });

const questionKey = (id: string): string => `chat:mcp-elicitation:${id}`;
const answerKey = (id: string): string => `chat:mcp-elicitation-answer:${id}`;

function guarded<T>(label: string, call: () => Promise<T>): Promise<T> {
  if (!redisClient.isReady) return Promise.reject(new Error('Redis not ready'));
  return withTimeout(call(), REDIS_TIMEOUT_MS, label);
}

export const elicitationStore = {
  open: async (userId: string, question: McpElicitation, ttlMs: number): Promise<void> => {
    await guarded('elicitation open', () =>
      redisClient.set(questionKey(question.elicitationId), JSON.stringify({ userId, question }), {
        PX: ttlMs,
      })
    );
  },

  /** The open question, or null when it is gone or somebody else's. */
  find: async (userId: string, id: string): Promise<McpElicitation | null> => {
    const raw = await guarded('elicitation find', () => redisClient.get(questionKey(id)));
    if (raw == null) return null;
    const stored = openSchema.parse(JSON.parse(String(raw)));
    return stored.userId === userId ? stored.question : null;
  },

  /** False when the question was answered or withdrawn in the meantime. */
  answer: async (id: string, answer: McpElicitationAnswer): Promise<boolean> => {
    // Deleting the question is the claim: of two tabs, one gets to answer.
    const claimed = await guarded('elicitation claim', () => redisClient.del(questionKey(id)));
    if (Number(claimed) !== 1) return false;
    await guarded('elicitation answer', () =>
      redisClient.set(answerKey(id), JSON.stringify(answer), { PX: ANSWER_TTL_MS })
    );
    return true;
  },

  take: async (id: string): Promise<McpElicitationAnswer | null> => {
    // Not GETDEL: a reply that arrives after the timeout would take the answer with it.
    const raw = await guarded('elicitation take', () => redisClient.get(answerKey(id)));
    if (raw == null) return null;
    const answer = mcpElicitationAnswerBodySchema.parse(JSON.parse(String(raw)));
    // Best effort; the TTL clears what is left.
    redisClient.del(answerKey(id)).catch(() => {});
    return answer;
  },

  /** Withdraw an unanswered question. False when an answer was already claimed. */
  close: async (id: string): Promise<boolean> =>
    Number(await guarded('elicitation close', () => redisClient.del(questionKey(id)))) === 1,
};
