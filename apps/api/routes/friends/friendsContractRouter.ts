/**
 * ts-rest contract router for Grünerator Friends (`/api/friends`). Auth and,
 * while `FRIENDS_ADMIN_ONLY` holds, the instance-admin gate sit on the prefix
 * in routes.ts.
 */
import { friendIdSchema, friendsContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { ensureFriendThread, listFriendSummaries } from '../../services/friends/friendThread.js';
import { runFriendProactive } from '../../services/friends/proactiveRun.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('friendsContractRouter');

const INTERNAL = { message: 'Friends sind gerade nicht erreichbar.' };
const ACTIVITY_LIMIT = 14;

const s = initServer();

export const friendsContractRouter = s.router(friendsContract, {
  list: async (args) => {
    try {
      const friends = await listFriendSummaries(getAuthedUser(args.req).id, friendIdSchema.options);
      return { status: 200 as const, body: { friends } };
    } catch (error) {
      log.error('[friends.list] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  thread: async (args) => {
    try {
      const thread = await ensureFriendThread(getAuthedUser(args.req).id, args.params.friendId);
      return { status: 200 as const, body: thread };
    } catch (error) {
      log.error('[friends.thread] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  activity: async (args) => {
    try {
      const rows = (await getPostgresInstance().query(
        `SELECT day::text AS day, outcome, reason, refs, updated_at
         FROM friend_runs
         WHERE user_id = $1 AND friend_id = $2 AND outcome <> 'pending'
         ORDER BY day DESC LIMIT ${ACTIVITY_LIMIT}`,
        [getAuthedUser(args.req).id, args.params.friendId]
      )) as Array<{
        day: string;
        outcome: 'posted' | 'silent' | 'failed';
        reason: string | null;
        refs: unknown;
        updated_at: Date | string;
      }>;
      return {
        status: 200 as const,
        body: {
          entries: rows.map((r) => ({
            day: r.day,
            outcome: r.outcome,
            reason: r.reason,
            refs: Array.isArray(r.refs)
              ? r.refs.filter((x): x is string => typeof x === 'string')
              : [],
            at: new Date(r.updated_at).toISOString(),
          })),
        },
      };
    } catch (error) {
      log.error('[friends.activity] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  run: async (args) => {
    try {
      const result = await runFriendProactive(getAuthedUser(args.req).id, args.params.friendId, {
        force: args.body.force === true,
      });
      if (!result) {
        return {
          status: 409 as const,
          body: {
            message:
              'Heute wurde schon nachgesehen, oder es fehlt der Thread bzw. die KI-Einwilligung.',
          },
        };
      }
      return { status: 200 as const, body: result };
    } catch (error) {
      log.error('[friends.run] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },
});

export function mountFriendsContractRouter(app: Application): void {
  createExpressEndpoints(friendsContract, friendsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'friendsContract'),
  });
}
