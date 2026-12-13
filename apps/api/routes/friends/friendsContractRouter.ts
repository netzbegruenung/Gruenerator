/**
 * ts-rest contract router for Grünerator Friends (`/api/friends`). Auth and,
 * while `FRIENDS_ADMIN_ONLY` holds, the instance-admin gate sit on the prefix
 * in routes.ts.
 */
import {
  friendIdSchema,
  friendsContract,
  type FriendId,
  type FriendSettingsResponse,
} from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getFriendPrefs, updateFriendPrefs } from '../../services/friends/friendPrefs.js';
import {
  listFriendProjectOptions,
  readFriendProject,
  setFriendProject,
  setFriendProjectDefaults,
} from '../../services/friends/friendProject.js';
import { suggestionsFromRoles } from '../../services/friends/friendRoles.js';
import {
  loadSharepicGallery,
  loadSharepicTrends,
} from '../../services/friends/friendSharepicLog.js';
import { recordSignal } from '../../services/friends/friendSignals.js';
import { ensureFriendThread, listFriendSummaries } from '../../services/friends/friendThread.js';
import { runFriendProactive } from '../../services/friends/proactiveRun.js';
import { loadReactionRates } from '../../services/friends/reactionRates.js';
import { loadUserRoles } from '../../services/roles/userRoles.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('friendsContractRouter');

const INTERNAL = { message: 'Friends sind gerade nicht erreichbar.' };
const ACTIVITY_LIMIT = 14;

const PROJECT_REFUSED = {
  not_member: 'Du bist in diesem Projekt nicht (mehr) Mitglied.',
  archived: 'Dieses Projekt ist archiviert.',
} as const;

/** Die Einstellungen samt Rollen-Vorschlägen, verknüpftem Projekt und Projektauswahl. */
async function settingsBody(userId: string, friendId: FriendId): Promise<FriendSettingsResponse> {
  const [prefs, roles, project, projectOptions] = await Promise.all([
    getFriendPrefs(userId, [friendId]),
    loadUserRoles(userId),
    readFriendProject(userId, friendId),
    listFriendProjectOptions(userId),
  ]);
  return {
    ...prefs.get(friendId)!,
    suggestions: suggestionsFromRoles(roles),
    project,
    projectOptions,
  };
}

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
        `SELECT day::text AS day, outcome, reason, refs, feedback, updated_at
         FROM friend_runs
         WHERE user_id = $1 AND friend_id = $2 AND outcome <> 'pending'
         ORDER BY day DESC LIMIT ${ACTIVITY_LIMIT}`,
        [getAuthedUser(args.req).id, args.params.friendId]
      )) as Array<{
        day: string;
        outcome: 'posted' | 'silent' | 'failed';
        reason: string | null;
        refs: unknown;
        feedback: 'positive' | 'negative' | null;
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
            feedback: r.feedback,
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
      const user = getAuthedUser(args.req);
      // `force` wirft den Lauf von heute weg und hebt damit das Tageslimit auf:
      // ein Prüfmittel für Instanz-Admins, auch wenn Friends für alle offen ist.
      const force = args.body.force === true && (await isInstanceAdmin(user.id, user.email));
      const result = await runFriendProactive(user.id, args.params.friendId, { force });
      if (!result) {
        return {
          status: 409 as const,
          body: {
            message:
              'Heute wurde schon nachgesehen, oder es fehlt der Thread bzw. die KI-Einwilligung.',
          },
        };
      }
      return { status: 200 as const, body: { outcome: result.outcome, reason: result.reason } };
    } catch (error) {
      log.error('[friends.run] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  getSettings: async (args) => {
    try {
      const body = await settingsBody(getAuthedUser(args.req).id, args.params.friendId);
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[friends.getSettings] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  settings: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { projectId, ...patch } = args.body;
      if (projectId !== undefined) {
        const linked = await setFriendProject(userId, args.params.friendId, projectId);
        if (linked !== 'ok') {
          return { status: 400 as const, body: { message: PROJECT_REFUSED[linked] } };
        }
      }
      await updateFriendPrefs(userId, args.params.friendId, patch);
      return { status: 200 as const, body: await settingsBody(userId, args.params.friendId) };
    } catch (error) {
      log.error('[friends.settings] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  projectDefaults: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { projectId, ...values } = args.body;
      const saved = await setFriendProjectDefaults(userId, args.params.friendId, projectId, values);
      if (saved === 'forbidden') {
        return {
          status: 403 as const,
          body: { message: 'Nur Admins des Projekts können das festlegen.' },
        };
      }
      return { status: 200 as const, body: await settingsBody(userId, args.params.friendId) };
    } catch (error) {
      log.error('[friends.projectDefaults] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  feedback: async (args) => {
    try {
      // Nur eine Nachricht, die ein Friend dieser Person von selbst geschrieben hat.
      const rows = await getPostgresInstance().query(
        `UPDATE friend_runs SET feedback = $3
         WHERE user_id = $1 AND message_id = $2
         RETURNING day`,
        [getAuthedUser(args.req).id, args.body.messageId, args.body.value]
      );
      if (rows.length === 0) {
        return { status: 404 as const, body: { message: 'Nachricht nicht gefunden.' } };
      }
      return { status: 200 as const, body: { ok: true as const } };
    } catch (error) {
      log.error('[friends.feedback] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  signal: async (args) => {
    try {
      const { kind, messageId, variantId, threadId } = args.body;
      const userId = getAuthedUser(args.req).id;
      const ref = messageId ? { messageId } : variantId ? { variantId } : null;
      // Auch ohne passenden Vorschlag 204: Clients melden für jede Nachricht und sollen
      // bei Nicht-Friend-Nachrichten keine Fehler sehen.
      const found = ref ? await recordSignal(userId, ref, kind) : false;
      // Überarbeitete Sharepics tragen eine neue Varianten-Id: dann der Thread.
      if (!found && variantId && threadId) await recordSignal(userId, { threadId }, kind);
      return { status: 204 as const, body: undefined };
    } catch (error) {
      log.error('[friends.signal] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  // Auch bei offenem Friends-Zugang nur für Instanz-Admins (das Präfix sperrt nur unter FRIENDS_ADMIN_ONLY).
  insights: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await isInstanceAdmin(user.id, user.email))) {
        return { status: 403 as const, body: { message: 'Administratorrechte erforderlich' } };
      }
      const { locale, landesverband, days } = args.query;
      const until = new Date();
      const since = new Date(until.getTime() - days * 86_400_000);
      const rows = await loadReactionRates({
        friendId: 'social',
        locale,
        landesverband: landesverband ?? null,
        since: since.toISOString().slice(0, 10),
        until: until.toISOString().slice(0, 10),
      });
      return { status: 200 as const, body: { rows } };
    } catch (error) {
      log.error('[friends.insights] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  sharepics: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await isInstanceAdmin(user.id, user.email))) {
        return { status: 403 as const, body: { message: 'Administratorrechte erforderlich' } };
      }
      const { locale, landesverband, topic, days, cursor } = args.query;
      const body = await loadSharepicGallery({
        locale: locale ?? null,
        landesverband: landesverband ?? null,
        topic: topic ?? null,
        days,
        cursor: cursor ?? null,
      });
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[friends.sharepics] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  sharepicTrends: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await isInstanceAdmin(user.id, user.email))) {
        return { status: 403 as const, body: { message: 'Administratorrechte erforderlich' } };
      }
      const { locale, landesverband, days, dimension } = args.query;
      const rows = await loadSharepicTrends({
        locale,
        landesverband: landesverband ?? null,
        days,
        dimension,
      });
      return { status: 200 as const, body: { rows } };
    } catch (error) {
      log.error('[friends.sharepicTrends] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },
});

export function mountFriendsContractRouter(app: Application): void {
  createExpressEndpoints(friendsContract, friendsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'friendsContract'),
  });
}
