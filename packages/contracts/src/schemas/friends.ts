/**
 * Zod schemas for "Grünerator Friends": specialised, persistent chats that also
 * write on their own. A friend is an ordinary chat thread bound to a friend id
 * (`chat_threads.friend_id`); these schemas describe the friends list, the
 * thread lookup and the activity log of the proactive runs.
 */
import { z } from 'zod';

import { sharepicVariantSchema } from './chatStreamEvents.js';
import { topicCategorySchema } from './monitor.js';
import { notebookInstagramPostSchema } from './notebook.js';

/** F0: stored in `chat_threads.friend_id` and `friend_runs.friend_id`. Additive only. */
export const friendIdSchema = z.enum(['social', 'assistenz']);
export type FriendId = z.infer<typeof friendIdSchema>;

/** What a proactive run decided. `failed` = the run broke, nothing was posted. */
export const friendRunOutcomeSchema = z.enum(['posted', 'silent', 'failed']);
export type FriendRunOutcome = z.infer<typeof friendRunOutcomeSchema>;

/**
 * F0: stored in `friend_signals.kind`. What a person did with a suggestion; additive only.
 * `posted_detected` is derived server-side, never reported by a client.
 */
export const friendSignalKindSchema = z.enum([
  'replied',
  'edited_sharepic',
  'copied_text',
  'opened_editor',
  'downloaded',
  'posted_detected',
]);
export type FriendSignalKind = z.infer<typeof friendSignalKindSchema>;

/** The signals a client may report itself. */
export const friendClientSignalKindSchema = z.enum(['copied_text', 'opened_editor', 'downloaded']);
export type FriendClientSignalKind = z.infer<typeof friendClientSignalKindSchema>;

/**
 * F0: stored in `friend_runs.kind`. Where a suggestion came from; additive only.
 * `eigenes` = from the person's own content (cards, project posts, files,
 * calendar); it never enters the reaction rates or the sharepic gallery.
 */
export const friendSuggestionKindSchema = z.enum(['jahrestag', 'landesverband', 'bund', 'eigenes']);
export type FriendSuggestionKind = z.infer<typeof friendSuggestionKindSchema>;

export const friendParamsSchema = z.object({ friendId: friendIdSchema });

/**
 * `tool_results.intent` of a message a friend wrote on its own. Read by the chat
 * client to offer 👍/👎 on exactly these messages.
 */
export const FRIEND_PROACTIVE_INTENT = 'friend_proactive';

/** F0: stored in `friend_runs.feedback`. */
export const friendFeedbackSchema = z.enum(['positive', 'negative']);
export type FriendFeedback = z.infer<typeof friendFeedbackSchema>;

/** F0: stored in `friend_prefs.paused_reason`. `failures` = paused after repeated failed runs. */
export const friendPausedReasonSchema = z.enum(['user', 'failures']);
export type FriendPausedReason = z.infer<typeof friendPausedReasonSchema>;

export const friendSummarySchema = z.object({
  id: friendIdSchema,
  threadId: z.string().nullable(),
  slugSuffix: z.string().nullable(),
  threadTitle: z.string().nullable(),
  /** The last message in the thread came from the friend and was written after the person's last one. */
  unread: z.boolean(),
  lastMessageAt: z.string().nullable(),
  /** Whether the friend writes on its own. Optional for older servers. */
  proactive: z.boolean().optional(),
  pausedReason: friendPausedReasonSchema.nullable().optional(),
});
export type FriendSummary = z.infer<typeof friendSummarySchema>;

/** `known`: die Friends, die der Client zeichnen kann, als Komma-Liste. */
export const friendsListQuerySchema = z.object({ known: z.string().optional() });

/** Unbekanntes fällt weg; `null` = nicht angegeben (ausgelieferte App). */
export function parseKnownFriends(raw: string | undefined): FriendId[] | null {
  if (raw === undefined) return null;
  const asked = new Set(raw.split(',').map((id) => id.trim()));
  return friendIdSchema.options.filter((id) => asked.has(id));
}

export const friendsListResponseSchema = z.object({ friends: z.array(friendSummarySchema) });
export type FriendsListResponse = z.infer<typeof friendsListResponseSchema>;

export const friendThreadResponseSchema = z.object({
  threadId: z.string(),
  slugSuffix: z.string(),
  threadTitle: z.string(),
});
export type FriendThreadResponse = z.infer<typeof friendThreadResponseSchema>;

export const friendActivityEntrySchema = z.object({
  day: z.string(),
  outcome: friendRunOutcomeSchema,
  reason: z.string().nullable(),
  refs: z.array(z.string()),
  at: z.string(),
  feedback: friendFeedbackSchema.nullable().optional(),
});
export type FriendActivityEntry = z.infer<typeof friendActivityEntrySchema>;

export const friendActivityResponseSchema = z.object({
  entries: z.array(friendActivityEntrySchema),
});
export type FriendActivityResponse = z.infer<typeof friendActivityResponseSchema>;

/** One line of a briefing section; `detail` is when and where. */
const friendBriefingItemSchema = z.object({
  title: z.string(),
  detail: z.string().nullable(),
  /** An app path or an external address. */
  url: z.string().nullable(),
});

/**
 * Groala's briefing in parts, for the card on `/friends`. Stored next to the
 * message as `tool_results.briefing`; the message itself stays Markdown. News
 * are left out, the page has its own cards for them.
 */
export const friendBriefingSchema = z.object({
  intro: z.string(),
  sections: z.array(
    z.object({
      title: z.string(),
      items: z.array(friendBriefingItemSchema),
      /** Says that something could not be read. */
      note: z.string().nullable(),
    })
  ),
  recap: z.string().nullable(),
});
export type FriendBriefing = z.infer<typeof friendBriefingSchema>;

/** What a friend last wrote on its own, and how today's run went. */
export const friendLatestResponseSchema = z.object({
  /** `null`: no run yet today. */
  today: z.enum(['pending', ...friendRunOutcomeSchema.options]).nullable(),
  /** Today's run left hints in the chat, also on a day without a briefing. */
  hinted: z.boolean().optional(),
  latest: z
    .object({
      /** Berlin day (`YYYY-MM-DD`) the message was written for. */
      day: z.string(),
      /** `null` for Soli and for messages older than this field. */
      briefing: friendBriefingSchema.nullable(),
    })
    .nullable(),
});
export type FriendLatestResponse = z.infer<typeof friendLatestResponseSchema>;

/** The card „Zuletzt aus den Landesverbänden“: the newest post of each, newest first. */
export const friendLvPostsResponseSchema = z.object({
  posts: z.array(
    /** `landesverband`: display name. */
    notebookInstagramPostSchema.extend({ landesverband: z.string() })
  ),
});
export type FriendLvPostsResponse = z.infer<typeof friendLvPostsResponseSchema>;

/** `force` runs again even if today's run already happened. */
export const friendRunBodySchema = z.object({ force: z.boolean().optional() });

export const friendRunResponseSchema = z.object({
  outcome: friendRunOutcomeSchema,
  reason: z.string().nullable(),
  /** No briefing, but new hints in the chat. */
  hinted: z.boolean().optional(),
});
export type FriendRunResponse = z.infer<typeof friendRunResponseSchema>;

/**
 * Landesverbände whose posts a friend can watch, as the code the social sync
 * tags each post with (`landesverband` payload, LV roster in the API). `none` =
 * no Landesverband. F0: stored in `friend_prefs.landesverband`.
 */
export const friendLandesverbandSchema = z.enum([
  'BW',
  'BY',
  'BE',
  'BB',
  'HB',
  'HH',
  'HE',
  'MV',
  'NI',
  'NRW',
  'RP',
  'SL',
  'SN',
  'LSA',
  'SH',
  'TH',
  'none',
]);
export type FriendLandesverband = z.infer<typeof friendLandesverbandSchema>;

export const FRIEND_LANDESVERBAND_LABELS: Record<FriendLandesverband, string> = {
  BW: 'Baden-Württemberg',
  BY: 'Bayern',
  BE: 'Berlin',
  BB: 'Brandenburg',
  HB: 'Bremen',
  HH: 'Hamburg',
  HE: 'Hessen',
  MV: 'Mecklenburg-Vorpommern',
  NI: 'Niedersachsen',
  NRW: 'Nordrhein-Westfalen',
  RP: 'Rheinland-Pfalz',
  SL: 'Saarland',
  SN: 'Sachsen',
  LSA: 'Sachsen-Anhalt',
  SH: 'Schleswig-Holstein',
  TH: 'Thüringen',
  none: 'Keiner',
};

/** F0: stored in `friend_prefs.platforms`. */
export const friendPlatformSchema = z.enum(['instagram', 'facebook']);
export type FriendPlatform = z.infer<typeof friendPlatformSchema>;

/** How the friend writes. F0: stored in `friend_prefs.tone`. */
export const friendToneSchema = z.enum(['locker', 'sachlich', 'knapp']);
export type FriendTone = z.infer<typeof friendToneSchema>;

/**
 * Hours (Europe/Berlin) the proactive worker runs in, per friend: `runHour` picks
 * one between `first` and `last`; `start` applies while it is `null`.
 */
export const FRIEND_RUN_HOURS: Record<FriendId, { first: number; last: number; start: number }> = {
  social: { first: 8, last: 19, start: 8 },
  assistenz: { first: 5, last: 19, start: 7 },
};
const RUN_HOUR_BOUNDS = Object.values(FRIEND_RUN_HOURS);

/** How many folders the daily run looks through. */
export const FRIEND_CLOUD_FOLDERS_MAX = 5;

/** A folder of a connected file store: the connection and a path below its root (`''` = the root). */
export const friendCloudFolderSchema = z.object({
  connectionId: z.string().min(1).max(200),
  path: z.string().max(500),
});
export type FriendCloudFolder = z.infer<typeof friendCloudFolderSchema>;

/** Settings every friend has, one column each in `friend_prefs`. */
const friendSharedFields = {
  /** „Meldet sich von selbst". */
  proactive: z.boolean(),
  /** Also send each proactive message by email. */
  email: z.boolean(),
  /** Earliest hour of the day for the run; `null` = the friend's `start`. */
  runHour: z
    .number()
    .int()
    .min(Math.min(...RUN_HOUR_BOUNDS.map((h) => h.first)))
    .max(Math.max(...RUN_HOUR_BOUNDS.map((h) => h.last)))
    .nullable(),
  tone: friendToneSchema,
  /** The daily run looks at the person's due cards and at new posts in the linked project. */
  readBoards: z.boolean(),
  /** Folders the daily run checks for new files; empty = none. */
  cloudFolders: z.array(friendCloudFolderSchema).max(FRIEND_CLOUD_FOLDERS_MAX),
  /** The daily run looks at the next days in the connected calendars. */
  readCalendar: z.boolean(),
  /** The connector (`mcp_servers` id) the friend's chat uses unless the person names another. */
  connectorId: z.string().uuid().nullable(),
};

/** Shared settings that only act for friends with a daily rhythm. */
const friendRhythmFields = {
  /** Also send each proactive message as a push notification. */
  push: z.boolean(),
  /** Days the friend writes on: 0 (Sunday) to 6 (Saturday). */
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
};

/** What only the social friend has; stored together in `friend_prefs.own`. */
export const socialOwnSettingsSchema = z.object({
  /** Attach a sharepic draft to each proactive message. */
  sharepic: z.boolean(),
  /** Look at what was posted a year ago today. */
  anniversaries: z.boolean(),
  /** `null` = derived from the person's roles. */
  landesverband: friendLandesverbandSchema.nullable(),
  platforms: z.array(friendPlatformSchema).min(1),
  /** What the person posts for, e.g. „Ortsverband Alfter" — goes into message and sharepic. */
  postsFor: z.string().trim().max(120).nullable(),
  /** The person's own account name, as background. */
  account: z.string().trim().max(60).nullable(),
});

/** What a hint of the general assistant is about. Stored in `friend_hints.kind`. */
export const friendHintKindSchema = z.enum([
  'ueberschneidung',
  'zwei_zeiten',
  'karte_liegt',
  'erwaehnung',
  'umfrage',
]);
export type FriendHintKind = z.infer<typeof friendHintKindSchema>;

/** What only the general assistant has: the parts of its daily briefing and its hints. */
export const assistenzOwnSettingsSchema = z.object({
  /** The day's situation. */
  lagebild: z.boolean(),
  /** News from the party. */
  partyNews: z.boolean(),
  /** A look back at the person's own work, with suggestions. */
  recap: z.boolean(),
  /** Single messages about something noticed in appointments, boards or projects. */
  hints: z.boolean(),
});

/** Each friend's own settings. */
export const friendOwnSettingsSchemas = {
  social: socialOwnSettingsSchema,
  assistenz: assistenzOwnSettingsSchema,
} satisfies Record<FriendId, z.ZodObject>;

/**
 * What a project sets for everyone whose friend thread lies in it. A person's
 * own value wins; `null` = the project sets nothing here.
 */
export const friendProjectDefaultsSchema = z.object({
  postsFor: socialOwnSettingsSchema.shape.postsFor,
  account: socialOwnSettingsSchema.shape.account,
  landesverband: socialOwnSettingsSchema.shape.landesverband,
});
export type FriendProjectDefaults = z.infer<typeof friendProjectDefaultsSchema>;

/** The one project the friend works in (its thread's project); `null` unlinks. */
const friendProjectIdField = z.string().uuid().nullable();

/**
 * What can be set for each friend, and nothing else. The route's body is the
 * union of all of them; saving checks against the friend's own.
 */
export const friendSettableSchemas = {
  social: z
    .strictObject({
      ...friendSharedFields,
      ...socialOwnSettingsSchema.shape,
      projectId: friendProjectIdField,
    })
    .partial(),
  assistenz: z
    .strictObject({
      ...friendSharedFields,
      ...friendRhythmFields,
      ...assistenzOwnSettingsSchema.shape,
    })
    .partial(),
} satisfies Record<FriendId, z.ZodType<object>>;

/** Any subset; older clients send only `{ proactive }`. */
export const friendSettingsBodySchema = z
  .object({
    ...friendSharedFields,
    ...friendRhythmFields,
    ...socialOwnSettingsSchema.shape,
    ...assistenzOwnSettingsSchema.shape,
    projectId: friendProjectIdField,
  })
  .partial();
export type FriendSettingsBody = z.infer<typeof friendSettingsBodySchema>;

/** What every friend stores per person (`friend_prefs`), without its own settings. */
export const friendPrefsSchema = z.object({
  ...friendSharedFields,
  ...friendRhythmFields,
  pausedReason: friendPausedReasonSchema.nullable(),
});
export type FriendPrefs = z.infer<typeof friendPrefsSchema>;
/** Everything stored for one friend. */
export type FriendPrefsOf<F extends FriendId> = FriendPrefs &
  z.infer<(typeof friendOwnSettingsSchemas)[F]>;

export const friendProjectOptionSchema = z.object({ id: z.string(), name: z.string() });
export type FriendProjectOption = z.infer<typeof friendProjectOptionSchema>;

/** What every settings answer may carry next to the stored values. */
const friendSettingsSourceFields = {
  /**
   * What the person has connected and may choose from. A chosen folder that is
   * not reachable right now stays in the list, so saving does not drop it.
   * Only in the GET answer: listing asks the connected stores live, so a save
   * leaves it out and the client keeps what it has. Optional for older servers.
   */
  sources: z
    .object({
      cloudFolders: z.array(friendCloudFolderSchema.extend({ label: z.string() })),
      calendarConnected: z.boolean(),
      connectors: z.array(z.object({ id: z.string(), name: z.string() })),
    })
    .optional(),
};

/** What only Soli's answer carries: it posts for someone and works in one project. */
const socialSettingsContextFields = {
  /**
   * Derived from the person's roles: what a run uses while `landesverband` or
   * `postsFor` is null, and what the settings offer. Optional for older servers.
   */
  suggestions: z
    .object({
      landesverband: friendLandesverbandSchema.nullable(),
      postsFor: z.array(z.string()),
    })
    .optional(),
  /**
   * The linked project, if the person is still an active member. A run and the
   * chat use its instructions, files, notebooks and memories. Optional for older servers.
   */
  project: z
    .object({
      id: z.string(),
      name: z.string(),
      /** The person is an admin of the project and may change `defaults`. */
      canEditDefaults: z.boolean(),
      defaults: friendProjectDefaultsSchema,
    })
    .nullable()
    .optional(),
  /** Projects the friend can be linked to. Optional for older servers. */
  projectOptions: z.array(friendProjectOptionSchema).optional(),
};

/** Soli's answer: flat, as shipped apps read it. `push` and `weekdays` do not act for it. */
const socialSettingsResponseSchema = z.object({
  /** Absent for Soli, so that its answer stays as it was. */
  friendId: z.literal('social').optional(),
  ...friendSharedFields,
  ...socialOwnSettingsSchema.shape,
  pausedReason: friendPausedReasonSchema.nullable(),
  ...socialSettingsContextFields,
  ...friendSettingsSourceFields,
});
export type SocialFriendSettingsResponse = z.infer<typeof socialSettingsResponseSchema>;

/** Groala's answer; Soli's fields are not in it. */
const assistenzSettingsResponseSchema = z.object({
  friendId: z.literal('assistenz'),
  ...friendSharedFields,
  ...friendRhythmFields,
  ...assistenzOwnSettingsSchema.shape,
  pausedReason: friendPausedReasonSchema.nullable(),
  ...friendSettingsSourceFields,
});
export type AssistenzFriendSettingsResponse = z.infer<typeof assistenzSettingsResponseSchema>;

/** Each friend's settings answer; its keys are the settings that friend knows. */
export const friendSettingsResponseSchemas = {
  social: socialSettingsResponseSchema,
  assistenz: assistenzSettingsResponseSchema,
} satisfies Record<FriendId, z.ZodObject>;

export const friendSettingsResponseSchema = z.discriminatedUnion('friendId', [
  socialSettingsResponseSchema,
  assistenzSettingsResponseSchema,
]);
export type FriendSettingsResponse = z.infer<typeof friendSettingsResponseSchema>;

/** 👍/👎 on a message the friend wrote on its own; `null` takes the rating back. */
export const friendFeedbackBodySchema = z.object({
  messageId: z.string().uuid(),
  value: friendFeedbackSchema.nullable(),
});
export const friendFeedbackResponseSchema = z.object({ ok: z.literal(true) });

export const friendOpenedResponseSchema = z.object({ ok: z.literal(true) });

/** Ein Client-Signal zu einem Vorschlag: an die Nachricht oder (Editor) an die Sharepic-Variante. */
export const friendSignalBodySchema = z
  .object({
    kind: friendClientSignalKindSchema,
    messageId: z.string().uuid().optional(),
    variantId: z.string().min(1).optional(),
    /**
     * Zum `variantId`: der Friend-Thread. Eine Überarbeitung bekommt eine neue
     * Varianten-Id; trifft die Id keinen Vorschlag, zählt der jüngste des Threads.
     */
    threadId: z.string().uuid().optional(),
  })
  .refine((b) => !!b.messageId !== !!b.variantId, {
    message: 'Genau eine von messageId und variantId.',
  });
export type FriendSignalBody = z.infer<typeof friendSignalBodySchema>;

/** A project admin sets what the project defines for this friend. */
export const friendProjectDefaultsBodySchema = friendProjectDefaultsSchema.extend({
  projectId: z.string().uuid(),
});
export type FriendProjectDefaultsBody = z.infer<typeof friendProjectDefaultsBodySchema>;

export const friendErrorResponseSchema = z.object({ message: z.string() });

/** `too_early`: before the friend's first hour, the client asks again later. */
export const friendVisitStatusSchema = z.enum(['posted', 'none', 'too_early']);
export type FriendVisitStatus = z.infer<typeof friendVisitStatusSchema>;
export const friendVisitResponseSchema = z.object({ status: friendVisitStatusSchema });

/** Locale of a suggestion (`profile.locale` of the run); Austria has its own rows. */
export const friendInsightsLocaleSchema = z.enum(['de-DE', 'de-AT']);
export type FriendInsightsLocale = z.infer<typeof friendInsightsLocaleSchema>;

/** One aggregate row of the reaction rates; floors (people, LV suggestions) are applied server-side. */
export const friendReactionRateSchema = z.object({
  kind: friendSuggestionKindSchema,
  topic: topicCategorySchema.nullable(),
  suggestions: z.number().int(),
  people: z.number().int(),
  reacted: z.number().int(),
  rejected: z.number().int(),
  posted: z.number().int(),
});
export type FriendReactionRate = z.infer<typeof friendReactionRateSchema>;

export const friendInsightsQuerySchema = z.object({
  locale: friendInsightsLocaleSchema.default('de-DE'),
  /** A Landesverband code (`friend_runs.landesverband`); absent = nationwide. */
  landesverband: friendLandesverbandSchema.exclude(['none']).optional(),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(30), z.literal(60), z.literal(90)]))
    .default(60),
});
export type FriendInsightsQuery = z.infer<typeof friendInsightsQuerySchema>;

export const friendInsightsResponseSchema = z.object({
  rows: z.array(friendReactionRateSchema),
});
export type FriendInsightsResponse = z.infer<typeof friendInsightsResponseSchema>;

/** Highest stage a suggestion reached: 0 none, 1 received, 2 used, 3 posted. */
export const friendSuggestionStageSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);

const friendSharepicFilterSchema = {
  /** A Landesverband code (`friend_runs.landesverband`); absent = all. */
  landesverband: friendLandesverbandSchema.exclude(['none']).optional(),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(30), z.literal(60), z.literal(90)]))
    .default(60),
};

export const friendSharepicsQuerySchema = z.object({
  locale: friendInsightsLocaleSchema.optional(),
  topic: topicCategorySchema.optional(),
  ...friendSharepicFilterSchema,
  /** Opaque keyset cursor from the previous page. */
  cursor: z.string().min(1).max(200).optional(),
});
export type FriendSharepicsQuery = z.infer<typeof friendSharepicsQuerySchema>;

/** One drafted sharepic of a friend. Never carries the person it was drafted for. */
export const friendSharepicItemSchema = z.object({
  variantId: z.string(),
  createdAt: z.string(),
  kind: friendSuggestionKindSchema.nullable(),
  topic: topicCategorySchema.nullable(),
  landesverband: friendLandesverbandSchema.exclude(['none']).nullable(),
  locale: friendInsightsLocaleSchema.nullable(),
  stage: friendSuggestionStageSchema,
  variant: sharepicVariantSchema,
});
export type FriendSharepicItem = z.infer<typeof friendSharepicItemSchema>;

export const friendSharepicsResponseSchema = z.object({
  items: z.array(friendSharepicItemSchema),
  nextCursor: z.string().nullable(),
});
export type FriendSharepicsResponse = z.infer<typeof friendSharepicsResponseSchema>;

export const friendSharepicTrendDimensionSchema = z.enum([
  'topic',
  'format',
  'background_kind',
  'item_type',
  'slide_count',
]);
export type FriendSharepicTrendDimension = z.infer<typeof friendSharepicTrendDimensionSchema>;

export const friendSharepicTrendsQuerySchema = z.object({
  locale: friendInsightsLocaleSchema.default('de-DE'),
  ...friendSharepicFilterSchema,
  dimension: friendSharepicTrendDimensionSchema.default('topic'),
});
export type FriendSharepicTrendsQuery = z.infer<typeof friendSharepicTrendsQuerySchema>;

export const friendSharepicTrendRowSchema = z.object({
  /** ISO Monday (Europe/Berlin) of the week. */
  week: z.string(),
  value: z.string(),
  drafts: z.number().int(),
  people: z.number().int(),
  /** 0..1: drafts with a signal or a thumbs-up, divided by drafts. */
  reactionRate: z.number(),
});
export type FriendSharepicTrendRow = z.infer<typeof friendSharepicTrendRowSchema>;

export const friendSharepicTrendsResponseSchema = z.object({
  rows: z.array(friendSharepicTrendRowSchema),
});
export type FriendSharepicTrendsResponse = z.infer<typeof friendSharepicTrendsResponseSchema>;

/**
 * Own social media posts a person imports from a platform's data export, so the
 * social friend can read them next to the party's posts. F0: stored in
 * `user_social_posts.platform` / `user_social_insights.platform`.
 */
export const socialImportPlatformSchema = z.enum(['instagram']);
export type SocialImportPlatform = z.infer<typeof socialImportPlatformSchema>;

/** F0: stored in `user_social_posts.kind`. */
export const socialImportKindSchema = z.enum(['post', 'reel', 'story']);
export type SocialImportKind = z.infer<typeof socialImportKindSchema>;

export const socialImportParamsSchema = z.object({ platform: socialImportPlatformSchema });

/** Posts per import request; the client sends a large export in several. */
export const SOCIAL_IMPORT_BATCH = 500;

export const socialImportPostSchema = z.object({
  /** Stable across exports: kind plus the file name of the first media item. */
  key: z.string().min(1).max(300),
  kind: socialImportKindSchema,
  caption: z.string().max(10_000),
  mediaCount: z.number().int().min(1).max(100),
  publishedAt: z.string().datetime(),
});
export type SocialImportPost = z.infer<typeof socialImportPostSchema>;

/**
 * One file of an account's past insights (`past_instagram_insights/*.json`) as
 * the label/value pairs it holds. Labels stay as Meta wrote them: the export
 * localises them to the account's language.
 */
export const socialImportInsightSchema = z.object({
  file: z.string().min(1).max(80),
  entries: z.array(z.object({ label: z.string().max(200), value: z.string().max(500) })).max(200),
});
export type SocialImportInsight = z.infer<typeof socialImportInsightSchema>;

export const socialImportBodySchema = z.object({
  posts: z.array(socialImportPostSchema).max(SOCIAL_IMPORT_BATCH),
  /** Sent with the first batch only; replaces what an earlier import stored. */
  insights: z.array(socialImportInsightSchema).max(20).optional(),
});
export type SocialImportBody = z.infer<typeof socialImportBodySchema>;

export const socialImportStatusSchema = z.object({
  platform: socialImportPlatformSchema,
  posts: z.number().int(),
  oldest: z.string().nullable(),
  newest: z.string().nullable(),
  importedAt: z.string().nullable(),
});
export type SocialImportStatus = z.infer<typeof socialImportStatusSchema>;

export const socialImportStatusResponseSchema = z.object({
  imports: z.array(socialImportStatusSchema),
});
export type SocialImportStatusResponse = z.infer<typeof socialImportStatusResponseSchema>;
