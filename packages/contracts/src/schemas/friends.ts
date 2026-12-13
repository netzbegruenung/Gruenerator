/**
 * Zod schemas for "Grünerator Friends": specialised, persistent chats that also
 * write on their own. A friend is an ordinary chat thread bound to a friend id
 * (`chat_threads.friend_id`); these schemas describe the friends list, the
 * thread lookup and the activity log of the proactive runs.
 */
import { z } from 'zod';

/** F0: stored in `chat_threads.friend_id` and `friend_runs.friend_id`. Additive only. */
export const friendIdSchema = z.enum(['social']);
export type FriendId = z.infer<typeof friendIdSchema>;

/** What a proactive run decided. `failed` = the run broke, nothing was posted. */
export const friendRunOutcomeSchema = z.enum(['posted', 'silent', 'failed']);
export type FriendRunOutcome = z.infer<typeof friendRunOutcomeSchema>;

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

/** `force` runs again even if today's run already happened. */
export const friendRunBodySchema = z.object({ force: z.boolean().optional() });

export const friendRunResponseSchema = z.object({
  outcome: friendRunOutcomeSchema,
  reason: z.string().nullable(),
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

/** Hours (Europe/Berlin) the proactive worker runs in; `runHour` picks the earliest. */
export const FRIEND_RUN_HOURS = { first: 8, last: 19 } as const;

const friendSettingsFields = {
  /** „Meldet sich von selbst". */
  proactive: z.boolean(),
  /** Also send each proactive message by email. */
  email: z.boolean(),
  /** Attach a sharepic draft to each proactive message. */
  sharepic: z.boolean(),
  /** Earliest hour of the day for the run; `null` = from 8 o'clock. */
  runHour: z.number().int().min(FRIEND_RUN_HOURS.first).max(FRIEND_RUN_HOURS.last).nullable(),
  /** Look at what was posted a year ago today. */
  anniversaries: z.boolean(),
  /** `null` = derived from the person's roles. */
  landesverband: friendLandesverbandSchema.nullable(),
  platforms: z.array(friendPlatformSchema).min(1),
  tone: friendToneSchema,
  /** What the person posts for, e.g. „Ortsverband Alfter" — goes into message and sharepic. */
  postsFor: z.string().trim().max(120).nullable(),
  /** The person's own account name, as background. */
  account: z.string().trim().max(60).nullable(),
};

/**
 * What a project sets for everyone whose friend thread lies in it. A person's
 * own value wins; `null` = the project sets nothing here.
 */
export const friendProjectDefaultsSchema = z.object({
  postsFor: friendSettingsFields.postsFor,
  account: friendSettingsFields.account,
  landesverband: friendSettingsFields.landesverband,
});
export type FriendProjectDefaults = z.infer<typeof friendProjectDefaultsSchema>;

/** Any subset; older clients send only `{ proactive }`. */
export const friendSettingsBodySchema = z
  .object({
    ...friendSettingsFields,
    /** The one project the friend works in (its thread's project); `null` unlinks. */
    projectId: z.string().uuid().nullable(),
  })
  .partial();
export type FriendSettingsBody = z.infer<typeof friendSettingsBodySchema>;

/** What is stored per person and friend (`friend_prefs`). */
export const friendPrefsSchema = z.object({
  ...friendSettingsFields,
  pausedReason: friendPausedReasonSchema.nullable(),
});
export type FriendPrefs = z.infer<typeof friendPrefsSchema>;

export const friendProjectOptionSchema = z.object({ id: z.string(), name: z.string() });
export type FriendProjectOption = z.infer<typeof friendProjectOptionSchema>;

export const friendSettingsResponseSchema = friendPrefsSchema.extend({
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
});
export type FriendSettingsResponse = z.infer<typeof friendSettingsResponseSchema>;

/** 👍/👎 on a message the friend wrote on its own; `null` takes the rating back. */
export const friendFeedbackBodySchema = z.object({
  messageId: z.string().uuid(),
  value: friendFeedbackSchema.nullable(),
});
export const friendFeedbackResponseSchema = z.object({ ok: z.literal(true) });

/** A project admin sets what the project defines for this friend. */
export const friendProjectDefaultsBodySchema = friendProjectDefaultsSchema.extend({
  projectId: z.string().uuid(),
});
export type FriendProjectDefaultsBody = z.infer<typeof friendProjectDefaultsBodySchema>;

export const friendErrorResponseSchema = z.object({ message: z.string() });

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
