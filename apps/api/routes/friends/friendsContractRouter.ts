/**
 * ts-rest contract router for Grünerator Friends (`/api/friends`). Auth sits on
 * the prefix in routes.ts; who may use which friend is asked per handler
 * (`friendAccess.ts`), answered with 404. `feedback` and `signal` only touch the
 * person's own rows.
 */
import {
  friendsContract,
  friendSettingsResponseSchemas,
  parseKnownFriends,
  socialImportPlatformSchema,
  type FriendId,
  type FriendSettingsResponse,
} from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { berlinDay, shiftDay } from '../../services/briefing/time.js';
import { accessibleFriends, canUseFriend } from '../../services/friends/friendAccess.js';
import { loadFriendLatest } from '../../services/friends/friendLatest.js';
import { markFriendOpened } from '../../services/friends/friendLedger.js';
import { getFriendPrefs } from '../../services/friends/friendPrefs.js';
import {
  listFriendProjectOptions,
  readFriendProject,
  setFriendProjectDefaults,
} from '../../services/friends/friendProject.js';
import { friendIsOn } from '../../services/friends/friendRhythm.js';
import { suggestionsFromRoles } from '../../services/friends/friendRoles.js';
import { saveFriendSettings } from '../../services/friends/friendSettings.js';
import {
  loadSharepicGallery,
  loadSharepicTrends,
} from '../../services/friends/friendSharepicLog.js';
import { recordSignal, recordVariantSignal } from '../../services/friends/friendSignals.js';
import { listFriendSources } from '../../services/friends/friendSources.js';
import {
  ensureFriendThread,
  findFriendThread,
  listFriendSummaries,
} from '../../services/friends/friendThread.js';
import { visitFriends } from '../../services/friends/friendVisit.js';
import { loadLvPosts } from '../../services/friends/lvPosts.js';
import {
  deleteSocialImport,
  importSocialPosts,
  readSocialImportStatus,
} from '../../services/friends/ownSocialPosts.js';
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
const NOT_FOUND = { status: 404 as const, body: { message: 'Nicht gefunden.' } };
const ACTIVITY_LIMIT = 14;

/** Die Einstellungen samt Rollen-Vorschlägen und Projekt: die Antwort nach dem Speichern. */
async function settingsBody(userId: string, friendId: FriendId): Promise<FriendSettingsResponse> {
  const [prefs, thread, roles, project, projectOptions] = await Promise.all([
    getFriendPrefs(userId, friendId),
    findFriendThread(userId, friendId),
    loadUserRoles(userId),
    readFriendProject(userId, friendId),
    listFriendProjectOptions(userId),
  ]);
  const full = {
    ...prefs,
    proactive: friendIsOn(friendId, prefs.proactive, thread !== null),
    // Solis Antwort trägt keine `friendId` und bleibt, wie sie war.
    ...(friendId !== 'social' && { friendId }),
    suggestions: suggestionsFromRoles(roles),
    project,
    projectOptions,
  };
  // Jeder Friend antwortet mit genau den Feldern seines Schemas.
  const known = friendSettingsResponseSchemas[friendId].shape;
  return Object.fromEntries(
    Object.entries(full).filter(([key]) => key in known)
  ) as FriendSettingsResponse;
}

const s = initServer();

export const friendsContractRouter = s.router(friendsContract, {
  list: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      const known = parseKnownFriends(args.query.known);
      // Ohne `known` fragt die ausgelieferte App: sie zeichnet bei jedem 200
      // alle Friends ihrer Registry, also nur Soli und ohne Zugang 404.
      const ids = await accessibleFriends(user, known ?? ['social']);
      if (known === null && ids.length === 0) return NOT_FOUND;
      const friends = await listFriendSummaries(user.id, ids);
      return { status: 200 as const, body: { friends } };
    } catch (error) {
      log.error('[friends.list] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  visit: async (args) => {
    // Wirft nie; ohne Zugang heißt es `none`.
    const status = await visitFriends(getAuthedUser(args.req));
    return { status: 200 as const, body: { status } };
  },

  thread: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, args.params.friendId))) return NOT_FOUND;
      const thread = await ensureFriendThread(user.id, args.params.friendId);
      return { status: 200 as const, body: thread };
    } catch (error) {
      log.error('[friends.thread] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  opened: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, args.params.friendId))) return NOT_FOUND;
      await markFriendOpened(user.id, args.params.friendId);
      return { status: 200 as const, body: { ok: true as const } };
    } catch (error) {
      log.error('[friends.opened] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  activity: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, args.params.friendId))) return NOT_FOUND;
      const rows = (await getPostgresInstance().query(
        `SELECT day::text AS day, outcome, reason, refs, feedback, updated_at
         FROM friend_runs
         WHERE user_id = $1 AND friend_id = $2 AND outcome <> 'pending'
         ORDER BY day DESC LIMIT ${ACTIVITY_LIMIT}`,
        [user.id, args.params.friendId]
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

  latest: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      const { friendId } = args.params;
      if (!(await canUseFriend(user, friendId))) return NOT_FOUND;
      const body = await loadFriendLatest(user.id, friendId, berlinDay(new Date()));
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[friends.latest] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  lvPosts: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, 'social'))) return NOT_FOUND;
      return { status: 200 as const, body: await loadLvPosts() };
    } catch (error) {
      log.error('[friends.lvPosts] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  run: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, args.params.friendId))) return NOT_FOUND;
      // `force` wirft den Lauf von heute weg und hebt damit das Tageslimit auf:
      // ein Prüfmittel für Instanz-Admins, auch wenn Friends für alle offen ist.
      const force = args.body.force === true && (await isInstanceAdmin(user.id, user.email));
      const result = await runFriendProactive(user.id, args.params.friendId, { force });
      if (result === 'deferred') {
        return {
          status: 409 as const,
          body: { message: 'Ich antworte dir gerade noch. Versuch es gleich noch einmal.' },
        };
      }
      if (!result) {
        return {
          status: 409 as const,
          body: {
            message:
              'Heute wurde schon nachgesehen, oder es fehlt der Thread bzw. die KI-Einwilligung.',
          },
        };
      }
      return {
        status: 200 as const,
        body: {
          outcome: result.outcome,
          reason: result.reason,
          ...(result.hinted && { hinted: true }),
        },
      };
    } catch (error) {
      log.error('[friends.run] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  getSettings: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, args.params.friendId))) return NOT_FOUND;
      const userId = user.id;
      const body = await settingsBody(userId, args.params.friendId);
      // Nur beim Laden: die Auswahl fragt die verbundenen Ablagen live ab und
      // hielte sonst jedes Speichern bis zu fünf Sekunden auf.
      const sources = await listFriendSources(userId, args.params.friendId, body.cloudFolders);
      return { status: 200 as const, body: { ...body, sources } };
    } catch (error) {
      log.error('[friends.getSettings] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  settings: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      const saved = await saveFriendSettings(user, args.params.friendId, args.body);
      if (!saved.ok) return { status: saved.status, body: { message: saved.message } };
      return { status: 200 as const, body: await settingsBody(user.id, args.params.friendId) };
    } catch (error) {
      log.error('[friends.settings] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  projectDefaults: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, args.params.friendId))) return NOT_FOUND;
      if (args.params.friendId !== 'social') {
        return {
          status: 400 as const,
          body: { message: 'Projekt-Vorgaben gibt es nur für Soli.' },
        };
      }
      const userId = user.id;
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
      // `rated` an der Nachricht schützt sie vor dem Ersetzen durch das nächste Briefing.
      const rows = await getPostgresInstance().query(
        `WITH run AS (
           UPDATE friend_runs SET feedback = $3
           WHERE user_id = $1 AND message_id = $2
           RETURNING message_id
         ), hint AS (
           UPDATE friend_hints SET feedback = $3
           WHERE user_id = $1 AND message_id = $2
           RETURNING message_id
         ), found AS (
           SELECT message_id FROM run UNION SELECT message_id FROM hint
         ), message AS (
           UPDATE chat_messages m
           SET tool_results = CASE WHEN $3::text IS NULL THEN m.tool_results - 'rated'
                 ELSE m.tool_results || '{"rated": true}'::jsonb END
           FROM found WHERE m.id = found.message_id
         )
         SELECT message_id FROM found`,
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
      if (messageId) await recordSignal(userId, { messageId }, kind);
      else if (variantId) await recordVariantSignal(userId, variantId, threadId ?? null, kind);
    } catch (error) {
      // Immer 204 (siehe Contract): Clients melden für jede Nachricht, ein
      // Signalfehler ist Beiwerk und gehört ins Log, nicht zum Client.
      log.error('[friends.signal] Error:', error);
    }
    return { status: 204 as const, body: undefined };
  },

  // Auswertungen und Export gehören zu Soli: ohne Zugang zu ihm 404. Die
  // Auswertungen bleiben auch bei offenem Zugang bei den Instanz-Admins.
  insights: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, 'social'))) return NOT_FOUND;
      if (!(await isInstanceAdmin(user.id, user.email))) {
        return { status: 403 as const, body: { message: 'Administratorrechte erforderlich' } };
      }
      const { locale, landesverband, days } = args.query;
      // `friend_runs.day` ist ein Berliner Tag, kein UTC-Tag.
      const until = berlinDay(new Date());
      const rows = await loadReactionRates({
        friendId: 'social',
        locale,
        landesverband: landesverband ?? null,
        since: shiftDay(until, -days),
        until,
      });
      return { status: 200 as const, body: { rows } };
    } catch (error) {
      log.error('[friends.insights] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  socialImportStatus: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, 'social'))) return NOT_FOUND;
      const userId = user.id;
      const imports = await Promise.all(
        socialImportPlatformSchema.options.map((p) => readSocialImportStatus(userId, p))
      );
      return { status: 200 as const, body: { imports } };
    } catch (error) {
      log.error('[friends.socialImportStatus] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  sharepics: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, 'social'))) return NOT_FOUND;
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

  socialImport: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, 'social'))) return NOT_FOUND;
      const status = await importSocialPosts(user.id, args.params.platform, args.body);
      return { status: 200 as const, body: status };
    } catch (error) {
      log.error('[friends.socialImport] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },

  sharepicTrends: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, 'social'))) return NOT_FOUND;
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

  deleteSocialImport: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      if (!(await canUseFriend(user, 'social'))) return NOT_FOUND;
      const status = await deleteSocialImport(user.id, args.params.platform);
      return { status: 200 as const, body: status };
    } catch (error) {
      log.error('[friends.deleteSocialImport] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },
});

export function mountFriendsContractRouter(app: Application): void {
  createExpressEndpoints(friendsContract, friendsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'friendsContract'),
  });
}
