/**
 * `friend_einstellungen`: ein Friend liest und ändert seine eigenen
 * Einstellungen aus dem Chat. Ändern legt nur eine Bestätigungskarte mit alt
 * und neu an; gespeichert wird nach dem Klick über `saveFriendSettings`. Der
 * Friend kommt immer aus dem Thread, nie aus den Argumenten.
 */
import {
  FRIEND_LANDESVERBAND_LABELS,
  FRIEND_RUN_HOURS,
  friendPlatformSchema,
  friendSettableSchemas,
  type FriendId,
  type FriendLandesverband,
  type FriendPrefsOf,
  type FriendSettingsBody,
  type FriendTone,
} from '@gruenerator/contracts';
import { getFriend } from '@gruenerator/shared/agents';
import {
  FRIEND_WEEKDAYS,
  friendWeekdaysLabel,
  getSettingsEntry,
} from '@gruenerator/shared/settings';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { berlinDay, berlinHour, shiftDay, weekdayOf } from '../../../services/briefing/time.js';
import { hasRun } from '../../../services/friends/friendLedger.js';
import { getFriendPrefs } from '../../../services/friends/friendPrefs.js';
import { saveFriendSettings } from '../../../services/friends/friendSettings.js';
import { hasReadableCalendar } from '../../../services/friends/friendSources.js';
import { awaitingConfirmation } from '../services/awaitingConfirmation.js';
import { emitToolConfirmAction, newActionId } from '../services/confirmActionService.js';

import { werkzeugFehler } from './toolFailure.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { SSEWriter } from '../services/sseHelpers.js';

const FRIENDS_LINK = '[Einstellungen → Friends](/settings/friends)';
const CONNECTORS_LINK = '[Einstellungen → Konnektoren](/settings/konnektoren)';

/** Nur auf der Einstellungsseite wählbar, nicht per Karte. */
const SETTINGS_ONLY = {
  cloudFolders: `Ordner wählt die Person selbst unter ${FRIENDS_LINK}.`,
  connectorId: `Den Konnektor wählt die Person unter ${FRIENDS_LINK}; verbunden wird er unter ${CONNECTORS_LINK}.`,
  projectId: `Das Projekt wählt die Person selbst unter ${FRIENDS_LINK}.`,
} as const;

/** Steuern nur noch die Schlagzeilen, die das Briefing nicht mehr schreibt; bleiben im Vertrag. */
const RETIRED = ['lagebild', 'partyNews'] as const;

type SettableKey<F extends FriendId> = Exclude<
  keyof (typeof friendSettableSchemas)[F]['shape'],
  keyof typeof SETTINGS_ONLY | (typeof RETIRED)[number]
>;

/** Setzbares Feld → Eintrag im Einstellungs-Katalog; dessen Titel steht auf der Karte. */
const CATALOG_IDS: { [F in FriendId]: Record<SettableKey<F>, string> } = {
  social: {
    proactive: 'proaktiv',
    runHour: 'uhrzeit',
    sharepic: 'sharepic',
    email: 'mail',
    postsFor: 'postet_fuer',
    account: 'account',
    landesverband: 'landesverband',
    platforms: 'plattformen',
    anniversaries: 'jahrestage',
    readBoards: 'boards',
    readCalendar: 'kalender',
    tone: 'ton',
  },
  assistenz: {
    proactive: 'tagesbriefing',
    runHour: 'uhrzeit',
    weekdays: 'wochentage',
    push: 'push',
    email: 'mail',
    readBoards: 'boards',
    readCalendar: 'kalender',
    hints: 'hinweise',
    recap: 'rueckblick',
    tone: 'ton',
  },
};

const chatKeys = (friendId: FriendId): string[] => Object.keys(CATALOG_IDS[friendId]);

function settingLabel(friendId: FriendId, key: string): string {
  const id = `friends.${friendId}.${(CATALOG_IDS[friendId] as Record<string, string>)[key]}`;
  return getSettingsEntry(id)?.title ?? key;
}

const TONES: Record<FriendTone, string> = {
  locker: 'Locker',
  sachlich: 'Sachlich',
  knapp: 'Knapp',
};

function formatSetting(friendId: FriendId, key: string, value: unknown): string {
  if (typeof value === 'boolean') return value ? 'an' : 'aus';
  switch (key) {
    case 'runHour':
      return `ab ${(value as number | null) ?? FRIEND_RUN_HOURS[friendId].start} Uhr`;
    case 'weekdays':
      return friendWeekdaysLabel(value as number[]);
    case 'tone':
      return TONES[value as FriendTone];
    case 'landesverband':
      return value
        ? FRIEND_LANDESVERBAND_LABELS[value as FriendLandesverband]
        : 'aus deinen Rollen';
    case 'platforms':
      return friendPlatformSchema.options
        .filter((platform) => (value as string[]).includes(platform))
        .map((platform) => platform.charAt(0).toUpperCase() + platform.slice(1))
        .join(', ');
    default:
      return (value as string | null) || 'nicht gesetzt';
  }
}

interface SettingChange {
  field: string;
  label: string;
  before: string;
  after: string;
  value: unknown;
}

function settingChanges(
  friendId: FriendId,
  before: FriendPrefsOf<FriendId>,
  patch: FriendSettingsBody
): SettingChange[] {
  const current = before as unknown as Record<string, unknown>;
  const wanted = patch as Record<string, unknown>;
  return chatKeys(friendId)
    .filter((field) => wanted[field] !== undefined)
    .map((field) => {
      const value = wanted[field] === '' ? null : wanted[field];
      return {
        field,
        label: settingLabel(friendId, field),
        before: formatSetting(friendId, field, current[field]),
        after: formatSetting(friendId, field, value),
        value,
      };
    })
    .filter((change) => change.before !== change.after);
}

/** Die Zeilen der Karte: nur was sich ändert, als „alt → neu“. */
export function describeSettingsChange(
  friendId: FriendId,
  before: FriendPrefsOf<FriendId>,
  patch: FriendSettingsBody
): Array<{ key: string; value: string }> {
  return settingChanges(friendId, before, patch).map((c) => ({
    key: c.label,
    value: `${c.before} → ${c.after}`,
  }));
}

/** Die setzbaren Felder eines Friends, aus dem Vertrag; die Uhrzeit mit seinen Grenzen. */
function changeSchema(friendId: FriendId) {
  const { first, last } = FRIEND_RUN_HOURS[friendId];
  const settable = Object.entries(friendSettableSchemas[friendId].shape).filter(
    ([key]) => !(key in SETTINGS_ONLY) && !(RETIRED as readonly string[]).includes(key)
  );
  const shape: Record<string, z.ZodType> = Object.fromEntries(
    settable.map(([key, schema]) => [
      key,
      (schema as z.ZodType).describe(settingLabel(friendId, key)),
    ])
  );
  shape.runHour = z
    .number()
    .int()
    .min(first)
    .max(last)
    .nullable()
    .optional()
    .describe(`Früheste Uhrzeit (${first}–${last} Uhr), null = Standard`);
  if ('weekdays' in shape) {
    shape.weekdays = (shape.weekdays as z.ZodType).describe(
      'Wochentage: 0 = Sonntag bis 6 = Samstag'
    );
  }
  return z.object(shape);
}

/** Beispielsätze je Friend: nur was es bei ihm auch gibt. */
const EXAMPLES: Record<FriendId, string> = {
  social: '„meld dich von selbst“, „erst ab 9 Uhr“, „ohne Sharepic“, „schreib sachlicher“',
  assistenz:
    '„Schalte das Tagesbriefing ein“, „erst ab 9 Uhr“, „nur montags“, „schreib sachlicher“',
};

function toolDescription(friendId: FriendId): string {
  const { title } = getFriend(friendId);
  return [
    `Liest und ändert deine eigenen Einstellungen als ${title} (${chatKeys(friendId)
      .map((key) => settingLabel(friendId, key))
      .join(', ')}).`,
    `Nutze es, wenn die Person an DIR etwas umstellen will, z. B. ${EXAMPLES[friendId]} — nicht für wiederkehrende Aufgaben.`,
    '`aendern` zeigt nur eine Bestätigungskarte mit alt und neu; gespeichert wird erst nach dem Klick. Gib nur die Felder an, die sich ändern sollen.',
    `Ordner, Konnektor und Projekt wählt die Person selbst unter ${FRIENDS_LINK}; Kalender und Konnektoren verbindet sie unter ${CONNECTORS_LINK}.`,
  ].join(' ');
}

export function makeFriendSettingsTool(deps: {
  state: ChatGraphState;
  sse: SSEWriter;
  threadId: string | null;
}): Tool {
  const friendId = deps.state.friendContext!.friendId;
  const { title } = getFriend(friendId);
  const changes = changeSchema(friendId);

  return tool({
    description: toolDescription(friendId),
    inputSchema: z.object({
      aktion: z.enum(['lesen', 'aendern']),
      // Lose, damit Ordner oder ein fremdes Feld eine Antwort bekommen statt eines Schema-Fehlers.
      aenderung: z.looseObject(changes.shape).optional(),
    }),
    execute: async ({ aktion, aenderung }) => {
      const userId = deps.state.agentConfig.userId;
      if (!userId || !deps.threadId) {
        return werkzeugFehler({
          art: 'nicht_verfuegbar',
          ursache: 'Einstellungen lassen sich nur im Chat eines Friends ändern',
        });
      }
      const before: FriendPrefsOf<FriendId> = await getFriendPrefs(userId, friendId);

      if (aktion === 'lesen') {
        const current = before as unknown as Record<string, unknown>;
        return {
          einstellungen: Object.fromEntries(
            chatKeys(friendId).map((key) => [
              settingLabel(friendId, key),
              formatSetting(friendId, key, current[key]),
            ])
          ),
          ordner: before.cloudFolders.length,
          konnektor: before.connectorId ? 'gewählt' : 'keiner',
          note: `Ordner, Konnektor und Projekt: ${FRIENDS_LINK}.`,
        };
      }

      const hints = new Set<string>();
      const wanted: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(aenderung ?? {})) {
        if (value === undefined) continue;
        if (key in SETTINGS_ONLY) hints.add(SETTINGS_ONLY[key as keyof typeof SETTINGS_ONLY]);
        else if (chatKeys(friendId).includes(key)) wanted[key] = value;
        else hints.add(`Die Einstellung „${key}“ gibt es bei ${title} nicht.`);
      }

      const parsed = changes.safeParse(wanted);
      if (!parsed.success) {
        const { first, last } = FRIEND_RUN_HOURS[friendId];
        const badHour = parsed.error.issues.some((issue) => issue.path[0] === 'runHour');
        return werkzeugFehler({
          art: 'ungueltige_eingabe',
          ursache: badHour
            ? `Die Uhrzeit muss zwischen ${first} und ${last} Uhr liegen`
            : 'Dieser Wert ist für die Einstellung nicht möglich',
        });
      }
      const patch = parsed.data as FriendSettingsBody;

      if (patch.readCalendar === true && !(await hasReadableCalendar(userId, friendId))) {
        delete patch.readCalendar;
        hints.add(`Es ist noch kein Kalender verbunden: erst unter ${CONNECTORS_LINK} verbinden.`);
      }

      const changed = settingChanges(friendId, before, patch);
      if (changed.length === 0) {
        return {
          ok: true,
          geaendert: false,
          note: [...hints].join(' ') || 'Das ist schon so eingestellt, es gibt nichts zu ändern.',
        };
      }

      await emitToolConfirmAction(
        deps.sse,
        {
          actionId: newActionId(),
          threadId: deps.threadId,
          userId,
          title: 'Einstellungen ändern',
          preview: changed.map((c) => `${c.label}: ${c.before} → ${c.after}`).join(', '),
          createdAt: Date.now(),
          type: 'change_friend_settings',
          payload: {
            friendId,
            patch: Object.fromEntries(changed.map((c) => [c.field, c.value])) as FriendSettingsBody,
          },
        },
        describeSettingsChange(friendId, before, patch)
      );
      return awaitingConfirmation(
        ['Die Bestätigungskarte für die Einstellungen liegt bereit.', ...hints].join(' ')
      );
    },
  });
}

/** Wann die erste eigene Nachricht kommt, nachdem die Person den Friend eingeschaltet hat. */
async function firstMessageSentence(userId: string, friendId: FriendId): Promise<string> {
  const prefs = (await getFriendPrefs(userId, friendId)) as Partial<FriendPrefsOf<'assistenz'>> &
    FriendPrefsOf<FriendId>;
  const { first, last, start } = FRIEND_RUN_HOURS[friendId];
  const from = prefs.runHour ?? start;
  const now = new Date();
  const today = berlinDay(now);
  const hour = berlinHour(now);
  const ran = await hasRun(userId, friendId, today);

  if (friendId === 'social') {
    const day = !ran && hour <= last ? 'heute' : 'morgen';
    return `${getFriend(friendId).title} meldet sich, sobald es einen Anlass gibt, frühestens ${day} ab ${from} Uhr.`;
  }

  // Groala läuft beim ersten Besuch des Tages, ab der ersten möglichen Stunde.
  const weekdays = prefs.weekdays ?? [];
  if (!ran && weekdays.includes(weekdayOf(today))) {
    return hour >= first
      ? 'Die erste Nachricht kommt gleich beim nächsten Öffnen.'
      : `Die erste Nachricht kommt ab heute um ${from} Uhr.`;
  }
  for (let delta = 1; delta <= 7; delta++) {
    const weekday = weekdayOf(shiftDay(today, delta));
    if (!weekdays.includes(weekday)) continue;
    const when = delta === 1 ? 'morgen' : FRIEND_WEEKDAYS.find((w) => w.day === weekday)!.name;
    return `Die erste Nachricht kommt ab ${when} um ${from} Uhr.`;
  }
  return '';
}

/** Nach dem Klick: speichern (prüft Zugang und Grenzen neu) und sagen, was gilt. */
export async function applyFriendSettings(
  userId: string,
  payload: { friendId: FriendId; patch: FriendSettingsBody }
): Promise<{ ok: true; message: string; url: string } | { ok: false; message: string }> {
  const { friendId, patch } = payload;
  const saved = await saveFriendSettings({ id: userId }, friendId, patch);
  if (!saved.ok) return { ok: false, message: saved.message };

  const applied = Object.entries(patch)
    .map(([key, value]) => `${settingLabel(friendId, key)} ${formatSetting(friendId, key, value)}`)
    .join(', ');
  const next = patch.proactive === true ? await firstMessageSentence(userId, friendId) : '';
  return {
    ok: true,
    message: [`Gespeichert: ${applied}.`, next].filter(Boolean).join(' '),
    url: `/settings/friends?friend=${friendId}`,
  };
}
