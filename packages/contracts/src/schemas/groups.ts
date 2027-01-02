/**
 * Zod schemas for public-group discovery and admin-moderated join requests.
 *
 * Single source of truth for the closed sets shared across the stack:
 *   - group role      (admin | member)
 *   - group audience  (de-DE | de-AT | all)  — Austria is a first-class locale
 *   - join request status (pending | approved | denied)
 *
 * The Drizzle schema (apps/api/database/schema/groups.ts) imports the inferred
 * types from here so the DB row types stay narrowed to these unions.
 */
import { z } from 'zod';

import { collabSubtypeSchema } from './docs.js';
import { reactionSummariesSchema } from './entityReactions.js';
import { userAgentSchema } from './userAgents.js';

// ── Closed sets ───────────────────────────────────────────────────────────────

export const groupRoleSchema = z.enum(['admin', 'member']);
export type GroupRole = z.infer<typeof groupRoleSchema>;

/**
 * Which project notifications reach the member by email (per membership,
 * `group_memberships.email_notifications`). In-app notifications are unaffected.
 * 'mentions' is the default: only what concerns the member directly.
 */
export const groupEmailNotificationsSchema = z.enum(['all', 'mentions', 'none']);
export type GroupEmailNotifications = z.infer<typeof groupEmailNotificationsSchema>;

export const groupAudienceSchema = z.enum(['de-DE', 'de-AT', 'all']);
export type GroupAudience = z.infer<typeof groupAudienceSchema>;

/**
 * Landesverband eines Projekts (Ids der Registry `LANDESVERBAENDE` in
 * `@gruenerator/shared/agents`; `landesverbandIds.vitest.ts` in der API hält
 * beide gleich). Contracts hängt nicht an shared, deshalb steht die Liste hier.
 */
export const landesverbandIdSchema = z.enum([
  'berlin',
  'hamburg',
  'mecklenburg-vorpommern',
  'thueringen',
  'brandenburg',
  'bayern',
  'sachsen-anhalt',
  'sachsen',
  'hessen',
  'nordrhein-westfalen',
  'saarland',
  'schleswig-holstein',
  'oesterreich',
]);
export type LandesverbandId = z.infer<typeof landesverbandIdSchema>;
/** Fixed tile palette for projects (no colour = the default blue tile); the colour values live with the renderers (shared `groupColors`). */
export const GROUP_COLORS = ['gruen', 'tanne', 'sonne', 'magenta', 'flieder'] as const;
export const groupColorSchema = z.enum(GROUP_COLORS);
export type GroupColor = z.infer<typeof groupColorSchema>;

export const joinRequestStatusSchema = z.enum(['pending', 'approved', 'denied']);
export type JoinRequestStatus = z.infer<typeof joinRequestStatusSchema>;

export const ALLOWED_LINK_ICONS = [
  'globe',
  'link',
  'mail',
  'calendar',
  'chat',
  'folder',
  'phone',
  'video',
  'document',
  'map',
  'signal',
  'whatsapp',
  'telegram',
  'discord',
  'slack',
  'mattermost',
  'canva',
  'figma',
  'miro',
  'drive',
  'nextcloud',
  'notion',
  'trello',
  'github',
  'zoom',
  'googlemeet',
  'youtube',
  'instagram',
  'mastodon',
  'linkedin',
  'x',
] as const;
export const groupLinkIconSchema = z.enum(ALLOWED_LINK_ICONS);

export const groupLinkSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  description: z.string().nullish(),
  icon: z.string(),
});
export type GroupLink = z.infer<typeof groupLinkSchema>;

// ── Response shapes ────────────────────────────────────────────────────────────

/**
 * A discoverable public group as shown on the /gruppen "Öffentliche Gruppen"
 * section. `request_status` is the calling user's current request state for
 * this group (null = never requested / can request).
 */
export const publicGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  avatar_url: z.string().nullable(),
  member_count: z.number(),
  audience: groupAudienceSchema,
  request_status: joinRequestStatusSchema.nullable(),
});
export type PublicGroup = z.infer<typeof publicGroupSchema>;

export const discoverGroupsResponseSchema = z.array(publicGroupSchema);

/** A pending join request with the requester's profile fields joined in. */
export const joinRequestSchema = z.object({
  id: z.string(),
  group_id: z.string(),
  user_id: z.string(),
  status: joinRequestStatusSchema,
  requested_at: z.string(),
  display_name: z.string().nullable(),
  first_name: z.string().nullable(),
  email: z.string().nullable(),
  avatar_robot_id: z.number().nullable(),
});
export type JoinRequest = z.infer<typeof joinRequestSchema>;

export const joinRequestsResponseSchema = z.array(joinRequestSchema);

export const requestToJoinResponseSchema = z.object({
  success: z.literal(true),
  status: joinRequestStatusSchema,
});

export const groupVisibilityResponseSchema = z.object({
  success: z.literal(true),
  is_public: z.boolean(),
  audience: groupAudienceSchema,
});

export const groupSuccessResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
});

export const groupErrorResponseSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});
export type GroupErrorResponse = z.infer<typeof groupErrorResponseSchema>;

// ── Request bodies ─────────────────────────────────────────────────────────────

export const setGroupVisibilityBodySchema = z.object({
  is_public: z.boolean(),
  audience: groupAudienceSchema,
});
export type SetGroupVisibilityBody = z.infer<typeof setGroupVisibilityBodySchema>;

// ── Core group CRUD / membership (migrated from the legacy raw routes) ─────────
//
// Date fields are wire strings (ISO). The server normalizes the pg `Date`
// objects via `toISOString()` before returning so the handler return types
// match these schemas.

export const groupSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullish(),
  created_at: z.string().nullish(),
  created_by: z.string().nullish(),
  join_token: z.string().nullish(),
  settings: z.record(z.string(), z.unknown()).nullish(),
  avatar_url: z.string().nullish(),
  links: z.array(groupLinkSchema).nullish(),
  role: z.string(),
  joined_at: z.string().nullish(),
  isAdmin: z.boolean(),
  // F0 stored value; behaviour follows membership, not this type.
  group_type: z.enum(['standard', 'personal']).nullish(),
  // The one system group every user belongs to: no member info, only instance
  // admins share. member_count is 0 there.
  is_system: z.boolean().nullish(),
  member_count: z.number().nullish(),
  content_count: z.number().nullish(),
  // Stable 6-char tail for the Notion-style URL `/gruppen/<name>-<suffix>`.
  slug_suffix: z.string().nullish(),
  // ISO time the project was archived; null/absent = active.
  archived_at: z.string().nullish(),
  color: groupColorSchema.nullish(),
  // Latest post, share, comment or visible chat in the project (ISO); absent on old servers.
  last_activity_at: z.string().nullish(),
  // Set on the automatic project of a Landesverband, which admins may rename.
  auto_landesverband: landesverbandIdSchema.nullish(),
});
export type GroupSummaryDto = z.infer<typeof groupSummarySchema>;

// Who may share content and write posts in a project (admins always may).
export const groupSharePolicySchema = z.enum(['members', 'admins']);
export type GroupSharePolicy = z.infer<typeof groupSharePolicySchema>;

export const groupDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullish(),
  created_at: z.string().nullish(),
  created_by: z.string().nullish(),
  join_token: z.string().nullish(),
  settings: z.record(z.string(), z.unknown()).nullish(),
  avatar_url: z.string().nullish(),
  links: z.array(groupLinkSchema).nullish(),
  is_public: z.boolean().nullish(),
  audience: groupAudienceSchema.nullish(),
  // F0 stored value; behaviour follows membership, not this type.
  group_type: z.enum(['standard', 'personal']).nullish(),
  is_system: z.boolean().nullish(),
  // Stable 6-char tail for the Notion-style URL `/gruppen/<name>-<suffix>`.
  slug_suffix: z.string().nullish(),
  // Explicit Landesverband: its recipe variants win over the person's active role.
  landesverband: landesverbandIdSchema.nullish(),
  // Chats im Projekt laden von sich aus nur die Textsorten-Rezepte des Projekts.
  recipes_exclusive: z.boolean().nullish(),
  archived_at: z.string().nullish(),
  color: groupColorSchema.nullish(),
  // Project-wide collaboration settings; defaults keep payloads of older servers parseable.
  chats_shared_default: z.boolean().default(true),
  share_policy: groupSharePolicySchema.default('members'),
  share_write_default: z.boolean().default(true),
  austausch_enabled: z.boolean().default(true),
  // Widget layout for members who never arranged their own; null = built-in default.
  // Read tolerantly: stored ids may outlive the enum.
  default_widget_layout: z
    .object({ main: z.array(z.string()), side: z.array(z.string()) })
    .nullish(),
});
export type GroupDetailDto = z.infer<typeof groupDetailSchema>;

// Sidebar cards a member can hide, and the views a project can open with.
// The ids are stored per member (F0): additive changes only.
export const projectSidebarCardSchema = z.enum([
  'anweisungen',
  'gedaechtnis',
  'wiederkehrend',
  'rezepte',
  'notebooks',
  'aufgaben',
  'inhalte',
  'cloud',
  'links',
  'mitglieder',
  // Added 2026-12 (additive, F0): activity feed and recent chats as widgets.
  'aktivitaet',
  'chats',
  // Added 2026-12 with the widget page: shared contents, the project's AI context
  // (instructions, context, recipes in one card) and the latest posts.
  'workplace',
  'projektwissen',
  'austausch',
  // Added 2026-12 (additive, F0): the next appointments of the project.
  'kalender',
]);
export type ProjectSidebarCard = z.infer<typeof projectSidebarCardSchema>;
/**
 * Column default of `group_memberships.main_widgets`: what a member's row holds
 * until they arrange the page. What the page shows by default is decided in
 * `resolveWidgetLayout` (`@gruenerator/shared/groups`).
 */
export const DEFAULT_MAIN_WIDGETS: readonly ProjectSidebarCard[] = ['aktivitaet'];
/**
 * Column default of `group_memberships.hidden_sidebar_cards`. Not a choice of
 * the person, so `resolveWidgetLayout` ignores these ids until the layout is
 * customized.
 */
export const DEFAULT_HIDDEN_SIDEBAR_CARDS: readonly ProjectSidebarCard[] = [
  'mitglieder',
  'cloud',
  'aufgaben',
  'chats',
];

export const projectViewSchema = z.enum([
  'uebersicht',
  'chats',
  'austausch',
  'inhalte',
  'aufgaben',
  'widgets',
  // Appended: replace `inhalte` as tabs (`inhalte` stays readable, F0).
  'office',
  'studio',
  // Appended: Office and Studio merged into one view (both stay readable, F0).
  'workplace',
]);
export type ProjectView = z.infer<typeof projectViewSchema>;

export const groupMembershipSchema = z.object({
  role: z.string(),
  joined_at: z.string().nullish(),
  isAdmin: z.boolean(),
  // F0 mirror of `email_notifications === 'none'` for shipped mobile binaries.
  notifications_muted: z.boolean().nullish(),
  email_notifications: groupEmailNotificationsSchema.nullish(),
  // Last time the member opened the project (ISO); null = never.
  last_seen_at: z.string().nullish(),
  // Stored ids may outlive the enum (older/newer clients): read tolerantly as strings.
  hidden_sidebar_cards: z.array(z.string()).default([]),
  // Widget order chosen by the member; empty = default order.
  widget_order: z.array(z.string()).default([]),
  // Read tolerantly as a string; null = default view.
  start_view: z.string().nullish(),
  // The Chats tab is opt-in per member.
  show_chats_tab: z.boolean().default(false),
  main_widgets: z.array(z.string()).optional(),
});
export type GroupMembershipDto = z.infer<typeof groupMembershipSchema>;

export const groupMemberSchema = z.object({
  user_id: z.string(),
  role: z.string(),
  joined_at: z.string().nullish(),
  first_name: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_robot_id: z.number().nullish(),
});
export type GroupMemberDto = z.infer<typeof groupMemberSchema>;

export const groupTokenRefSchema = z.object({ id: z.string(), name: z.string() });

// ── Request bodies ─────────────────────────────────────────────────────────────

export const createGroupBodySchema = z.object({
  name: z.string().min(1, 'Projektname ist erforderlich.'),
  description: z.string().nullish(),
  // F0: shipped mobile builds still send it. The server ignores it — every new
  // project is stored as 'standard' (one kind of project, members can join any time).
  groupType: z.enum(['standard', 'personal']).optional(),
});
export type CreateGroupBody = z.infer<typeof createGroupBodySchema>;

/**
 * A widget list as a client writes it back. Read tolerantly (`string[]` in the
 * membership), so an id this server doesn't know — written by a newer client,
 * or retired since — is dropped instead of failing the whole update with 400.
 */
const projectCardListSchema = z
  .array(z.string())
  .max(20)
  .transform((cards) => [
    ...new Set(
      cards.filter((c): c is ProjectSidebarCard => projectSidebarCardSchema.safeParse(c).success)
    ),
  ]);

export const updateGroupInfoBodySchema = z.object({
  name: z.string().nullish(),
  description: z.string().nullish(),
  // Free-form group settings (e.g. `templateTags`). Kept as a generic record so
  // the typed client accepts the frontend's `Record<string, unknown>` value.
  settings: z.record(z.string(), z.unknown()).nullish(),
  // `null` clears the Landesverband, omitted leaves it alone.
  landesverband: landesverbandIdSchema.nullish(),
  // „Nur Projekt-Rezepte verwenden"; absent leaves it alone.
  recipesExclusive: z.boolean().optional(),
  // null clears the colour (back to the default); absent leaves it alone.
  color: groupColorSchema.nullish(),
  // Project-wide collaboration settings; absent leaves each alone.
  chatsSharedDefault: z.boolean().optional(),
  sharePolicy: groupSharePolicySchema.optional(),
  shareWriteDefault: z.boolean().optional(),
  austauschEnabled: z.boolean().optional(),
  // Widget layout for everyone without their own; null = back to the built-in default.
  defaultWidgetLayout: z
    .object({ main: projectCardListSchema, side: projectCardListSchema })
    .nullish(),
});
export type UpdateGroupInfoBody = z.infer<typeof updateGroupInfoBodySchema>;

export const updateGroupNameBodySchema = z.object({
  name: z.string().nullish(),
});
export type UpdateGroupNameBody = z.infer<typeof updateGroupNameBodySchema>;

export const joinByTokenBodySchema = z.object({
  joinToken: z.string().min(1, 'Beitritts-Token ist erforderlich.'),
});
export type JoinByTokenBody = z.infer<typeof joinByTokenBodySchema>;

/** Invite people to a group by email — each address gets the join link. */
export const inviteToGroupBodySchema = z.object({
  emails: z
    .array(z.string().email('Ungültige E-Mail-Adresse.'))
    .min(1, 'Mindestens eine E-Mail-Adresse ist erforderlich.')
    .max(50, 'Maximal 50 Einladungen auf einmal.'),
});
export type InviteToGroupBody = z.infer<typeof inviteToGroupBodySchema>;

export const inviteToGroupResponseSchema = z.object({
  success: z.literal(true),
  sent: z.number(),
  // Addresses whose email could not be sent (e.g. SMTP unconfigured).
  failed: z.array(z.string()),
});
export type InviteToGroupResponse = z.infer<typeof inviteToGroupResponseSchema>;

export const regenerateJoinTokenResponseSchema = z.object({
  success: z.literal(true),
  join_token: z.string(),
});
export type RegenerateJoinTokenResponse = z.infer<typeof regenerateJoinTokenResponseSchema>;

export const memberRoleBodySchema = z.object({
  role: groupRoleSchema,
});
export type MemberRoleBody = z.infer<typeof memberRoleBodySchema>;

export const setGroupArchivedBodySchema = z.object({ archived: z.boolean() });
export type SetGroupArchivedBody = z.infer<typeof setGroupArchivedBodySchema>;

/** Body for muting/unmuting the caller's own notifications for a group. */
export const setGroupMuteBodySchema = z.object({
  muted: z.boolean(),
});
export type SetGroupMuteBody = z.infer<typeof setGroupMuteBodySchema>;

export const setGroupEmailNotificationsBodySchema = z.object({
  level: groupEmailNotificationsSchema,
});
export type SetGroupEmailNotificationsBody = z.infer<typeof setGroupEmailNotificationsBodySchema>;

export const setGroupViewPrefsBodySchema = z.object({
  hiddenSidebarCards: projectCardListSchema.optional(),
  // Full order of the widgets; [] resets to the default order.
  widgetOrder: projectCardListSchema.optional(),
  // null resets to the default view; absent leaves it alone.
  startView: projectViewSchema.nullish(),
  showChatsTab: z.boolean().optional(),
  mainWidgets: projectCardListSchema.optional(),
});
export type SetGroupViewPrefsBody = z.infer<typeof setGroupViewPrefsBodySchema>;

export const groupLinkBodySchema = z.object({
  title: z
    .string()
    .min(1, 'Titel ist erforderlich.')
    .max(100, 'Titel darf max. 100 Zeichen haben.'),
  url: z.string().regex(/^https?:\/\/.+/, 'URL muss mit http:// oder https:// beginnen.'),
  // The UI icon picker constrains this to ALLOWED_LINK_ICONS; the frontend
  // type is `string`, so the wire contract stays `string` to avoid casts.
  icon: z.string(),
  description: z.string().max(300, 'Beschreibung darf max. 300 Zeichen haben.').nullish(),
});
export type GroupLinkBody = z.infer<typeof groupLinkBodySchema>;

// ── Wrapper response shapes (mirror the legacy `{ success, ... }` envelopes) ───

export const listUserGroupsResponseSchema = z.object({
  success: z.literal(true),
  groups: z.array(groupSummarySchema),
});

export const groupCreateResponseSchema = z.object({
  success: z.literal(true),
  group: groupSummarySchema,
});

export const groupDetailsResponseSchema = z.object({
  success: z.literal(true),
  group: groupDetailSchema,
  membership: groupMembershipSchema,
});

/** Maps a pretty slug or raw UUID to the group's canonical id. */
export const groupResolveResponseSchema = z.object({
  success: z.literal(true),
  id: z.string(),
});

export const groupMembersResponseSchema = z.object({
  success: z.literal(true),
  members: z.array(groupMemberSchema),
});

export const verifyTokenResponseSchema = z.object({
  success: z.literal(true),
  group: groupTokenRefSchema,
  alreadyMember: z.boolean(),
});

export const joinGroupResponseSchema = z.object({
  success: z.literal(true),
  group: groupTokenRefSchema,
  alreadyMember: z.boolean().nullish(),
  message: z.string().nullish(),
});

export const groupLinkResponseSchema = z.object({
  success: z.literal(true),
  link: groupLinkSchema,
});

export const groupOkResponseSchema = z.object({
  success: z.literal(true),
});

export const groupMuteResponseSchema = z.object({
  success: z.literal(true),
  muted: z.boolean(),
});

export const groupEmailNotificationsResponseSchema = z.object({
  success: z.literal(true),
  level: groupEmailNotificationsSchema,
});

export const groupSeenResponseSchema = z.object({
  success: z.literal(true),
  last_seen_at: z.string(),
});

export const groupViewPrefsResponseSchema = z.object({
  success: z.literal(true),
  hidden_sidebar_cards: z.array(z.string()),
  widget_order: z.array(z.string()),
  start_view: z.string().nullable(),
  show_chats_tab: z.boolean(),
  main_widgets: z.array(z.string()),
});

// ── Content sharing (migrated from the legacy groupContent.ts routes) ──────────

export const groupContentTypeSchema = z.enum([
  'documents',
  'custom_generators',
  'notebook_collections',
  'user_documents',
  'database',
  'collaborative_documents',
  'system_notebooks',
  'system_agents',
  'user_agents',
  'canvas_template',
  'nextcloud_share_link',
  'user_text_forms',
  /** Ein mitgeliefertes Rezept (auch eines Landesverbands); `contentId` ist die Mention. */
  'system_recipes',
  /** Eine persönliche Website (`user_sites`); `permissions.write` macht die Mitglieder zu Bearbeiter*innen. */
  'user_sites',
  /** Eine Terminumfrage; die Freigabe zeigt den Mitgliedern ihren Link. */
  'schedule_polls',
]);
export type GroupContentType = z.infer<typeof groupContentTypeSchema>;

export const GROUP_SHARE_NOTE_MAX = 500;
export const GROUP_COMMENT_MAX = 2000;
/** Mehr Anheftungen verdrängen die älteste. */
export const GROUP_PIN_LIMIT = 3;

const shareNoteSchema = z.string().trim().max(GROUP_SHARE_NOTE_MAX);

export const shareContentBodySchema = z.object({
  contentType: groupContentTypeSchema,
  contentId: z.string().min(1, 'Content-ID ist erforderlich.'),
  /** Optionale Notiz, die im Gruppen-Feed über dem Beitrag steht. */
  note: shareNoteSchema.nullish(),
  permissions: z
    .object({
      read: z.boolean().nullish(),
      write: z.boolean().nullish(),
      collaborative: z.boolean().nullish(),
    })
    .nullish(),
});
export type ShareContentBody = z.infer<typeof shareContentBodySchema>;

export const unshareContentBodySchema = z.object({
  contentType: groupContentTypeSchema,
  contentId: z.string().min(1, 'Content-ID ist erforderlich.'),
});
export type UnshareContentBody = z.infer<typeof unshareContentBodySchema>;

export const contentPermissionsBodySchema = z.object({
  contentType: groupContentTypeSchema,
  permissions: z.record(z.string(), z.boolean()),
});
export type ContentPermissionsBody = z.infer<typeof contentPermissionsBodySchema>;

export const deleteContentBodySchema = z.object({
  contentType: groupContentTypeSchema,
});
export type DeleteContentBody = z.infer<typeof deleteContentBodySchema>;

/**
 * Feed-Metadaten einer Freigabe. Hängt als `share` an jedem Eintrag von
 * `GET /content` — additiv, alte Clients ignorieren das Feld.
 */
export const groupShareMetaSchema = z.object({
  shareId: z.string(),
  note: z.string().nullable(),
  pinnedAt: z.string().nullable(),
  pinnedByName: z.string().nullable(),
  commentCount: z.number().int(),
  reactions: reactionSummariesSchema.default([]),
});
export type GroupShareMeta = z.infer<typeof groupShareMetaSchema>;

/** Fehlt ein Feld (oder ist null), bleibt es unverändert; `note: ''` löscht die Notiz. */
export const updateGroupShareBodySchema = z
  .object({
    pinned: z.boolean().nullish(),
    note: shareNoteSchema.nullish(),
  })
  .refine((b) => b.pinned != null || b.note != null, {
    message: 'pinned oder note ist erforderlich.',
  });
export type UpdateGroupShareBody = z.infer<typeof updateGroupShareBodySchema>;

export const groupShareCommentSchema = z.object({
  id: z.string(),
  shareId: z.string(),
  /** Kommentar oberster Ebene, auf den geantwortet wird; null = selbst oben. */
  parentId: z.string().nullable(),
  userId: z.string().nullable(),
  authorName: z.string(),
  body: z.string(),
  createdAt: z.string(),
  reactions: reactionSummariesSchema.default([]),
});
export type GroupShareComment = z.infer<typeof groupShareCommentSchema>;

export const createGroupShareCommentBodySchema = z.object({
  body: z.string().trim().min(1, 'Kommentar ist leer.').max(GROUP_COMMENT_MAX),
  /** Antwort auf diesen Kommentar. Fehlt es, steht der Kommentar oben. */
  parentId: z.string().guid().nullish(),
});
export type CreateGroupShareCommentBody = z.infer<typeof createGroupShareCommentBodySchema>;

export const groupShareCommentsResponseSchema = z.object({
  success: z.literal(true),
  comments: z.array(groupShareCommentSchema),
});

export const groupShareCommentResponseSchema = z.object({
  success: z.literal(true),
  comment: groupShareCommentSchema,
});

// ── Feed: eigene Beiträge (Text + Dateien) ─────────────────────────────────

export const GROUP_POST_MAX = 5000;
export const GROUP_POST_FILE_LIMIT = 10;
export const GROUP_POST_FILE_MAX_BYTES = 25 * 1024 * 1024;

export const groupPostFileSchema = z.object({
  id: z.string(),
  file_name: z.string(),
  mime_type: z.string(),
  size_bytes: z.number().int(),
});
export type GroupPostFile = z.infer<typeof groupPostFileSchema>;

/**
 * Ein Beitrag im Bucket `group_posts`. Die Datei-URL baut der Client:
 * `/api/auth/groups/:groupId/posts/:postId/files/:fileId` (Upload und
 * Download sind Multipart bzw. binär und leben neben dem Contract).
 */
export const groupPostItemSchema = z
  .object({
    id: z.string(),
    body: z.string(),
    author_id: z.string().nullable(),
    created_at: z.string(),
    edited_at: z.string().nullable(),
    files: z.array(groupPostFileSchema),
    shared_by_name: z.string().nullish(),
    shared_by_id: z.string().nullish(),
    share: groupShareMetaSchema.nullish(),
  })
  .passthrough();
export type GroupPostItem = z.infer<typeof groupPostItemSchema>;

export const updateGroupPostBodySchema = z.object({
  body: z.string().trim().max(GROUP_POST_MAX),
});
export type UpdateGroupPostBody = z.infer<typeof updateGroupPostBodySchema>;

/** Antwort von `POST /api/auth/groups/:groupId/posts` (Multipart, kein Contract). */
export const groupPostCreatedResponseSchema = z.object({
  success: z.literal(true),
  postId: z.string(),
  shareId: z.string(),
});
export type GroupPostCreatedResponse = z.infer<typeof groupPostCreatedResponseSchema>;

/**
 * `GET /content` returns a fixed envelope keyed by display bucket, but each
 * bucket holds heterogeneous, dynamically-hydrated items (different source
 * tables per content type). The frontend already narrows these per-bucket via
 * its own casts, so most buckets keep loose records.
 */
const groupContentBucketSchema = z.array(z.record(z.string(), z.unknown()));

/**
 * The `collaborative_documents` bucket (docs/sheets/presentations/boards/canvas)
 * is homogeneous, so it gets a typed item — `document_subtype` reuses the closed
 * subtype enum. `.passthrough()` keeps the extra hydrated fields the frontend
 * reads (name/slug/thumbnail_url/…) without enumerating every one.
 */
export const projectSearchStateSchema = z.enum([
  'ready',
  'indexing',
  'failed',
  'not_searchable',
  'stale',
  'pending',
  'over_cap',
]);
export type ProjectSearchState = z.infer<typeof projectSearchStateSchema>;

export const groupCollabDocItemSchema = z
  .object({
    id: z.union([z.string(), z.number()]),
    title: z.string().nullish(),
    document_subtype: collabSubtypeSchema.nullish(),
    shared_at: z.string().nullish(),
    shared_by_name: z.string().nullish(),
    shared_by_id: z.string().nullish(),
    thumbnail_url: z.string().nullish(),
    share: groupShareMetaSchema.nullish(),
    /** Ob das Dokument im Suchbereich des Projekts liegt; `null`: Art wird nicht indexiert. */
    search_state: projectSearchStateSchema.nullish(),
  })
  .passthrough();

/**
 * A teammate's agent as the `user_agents` bucket carries it: every member reads
 * the bucket, and a group share lets them USE the agent, not read its prompt —
 * so `systemRole` is not part of the shape (#3781). `id` is the row UUID the
 * share points at; `.passthrough()` keeps the attached share metadata.
 */
export const groupSharedUserAgentSchema = userAgentSchema
  .omit({ systemRole: true })
  .extend({ id: z.string() })
  .passthrough();
export type GroupSharedUserAgent = z.infer<typeof groupSharedUserAgentSchema>;

export const groupContentResponseSchema = z.object({
  success: z.literal(true),
  content: z.object({
    documents: groupContentBucketSchema,
    generators: groupContentBucketSchema,
    notebooks: groupContentBucketSchema,
    texts: groupContentBucketSchema,
    templates: groupContentBucketSchema,
    collaborative_documents: z.array(groupCollabDocItemSchema),
    system_notebooks: groupContentBucketSchema,
    system_agents: groupContentBucketSchema,
    user_agents: z.array(groupSharedUserAgentSchema),
    canvas_templates: groupContentBucketSchema,
    /** Optional: ältere Server liefern den Bucket nicht. */
    group_posts: z.array(groupPostItemSchema).optional(),
    /** Rezepte (`user_text_forms`). Optional: ältere Server liefern den Bucket nicht. */
    recipes: groupContentBucketSchema.optional(),
    /** Mitgelieferte Rezepte (`system_recipes`). Optional: ältere Server liefern den Bucket nicht. */
    system_recipes: groupContentBucketSchema.optional(),
    /** Terminumfragen. Optional: ältere Server liefern den Bucket nicht. */
    schedule_polls: groupContentBucketSchema.optional(),
  }),
});
export type GroupContentResponse = z.infer<typeof groupContentResponseSchema>;

export const groupVorlagenResponseSchema = z.object({
  success: z.literal(true),
  vorlagen: z.array(z.record(z.string(), z.unknown())),
  tags: z.array(z.string()),
});

// Projekt-Anweisungen: ein Text, der für jeden Chat im Projekt gilt.
export const GROUP_INSTRUCTIONS_MAX = 2000;

export const groupInstructionsBodySchema = z.object({
  // Leer = Anweisungen entfernen.
  instructions: z.string().trim().max(GROUP_INSTRUCTIONS_MAX),
});
export type GroupInstructionsBody = z.infer<typeof groupInstructionsBodySchema>;

export const groupInstructionsResponseSchema = z.object({
  success: z.literal(true),
  instructions: z.string(),
  updatedAt: z.string().nullable(),
});
export type GroupInstructionsResponse = z.infer<typeof groupInstructionsResponseSchema>;

// ── Synchronisierte Ablagen als Projektwissen (#5945, experimentell) ───────

/** Woher eine Projektquelle ihre Dateien holt. */
export const groupCloudProviderSchema = z.enum(['wolke', 'google-drive']);
export type GroupCloudProvider = z.infer<typeof groupCloudProviderSchema>;

/** Ein Wolke-Ordner oder eine Google-Drive-Auswahl im Projekt. Lesen Mitglieder, ändern Admins. */
export const groupCloudSourceSchema = z.object({
  id: z.string(),
  provider: groupCloudProviderSchema,
  name: z.string(),
  includeSubfolders: z.boolean(),
  /** Dateien aus der Quelle, die gerade im Projektwissen liegen. */
  fileCount: z.number(),
  /** Noch nicht eingelesen — der stündliche Abgleich holt sie nach. */
  pendingCount: z.number(),
  lastSyncedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  attachedById: z.string(),
  attachedByName: z.string().nullable(),
});
export type GroupCloudSource = z.infer<typeof groupCloudSourceSchema>;

export const groupCloudSourcesResponseSchema = z.object({
  success: z.literal(true),
  sources: z.array(groupCloudSourceSchema),
});
export type GroupCloudSourcesResponse = z.infer<typeof groupCloudSourcesResponseSchema>;

export const attachGroupWolkeFolderBodySchema = z.object({
  url: z.string().trim().min(1).max(2000),
  includeSubfolders: z.boolean(),
  /** Anzeigename im Projekt; leer → Label des Freigabelinks bzw. „Wolke-Ordner". */
  name: z.string().trim().max(120).optional(),
});
export type AttachGroupWolkeFolderBody = z.infer<typeof attachGroupWolkeFolderBodySchema>;

/** Höchstens so viele Dateien je Picker-Auswahl. */
export const GROUP_DRIVE_PICK_MAX = 50;

/** Im Google-Picker gewählte Dateien (Scope `drive.file`: nur diese sind lesbar). */
export const attachGroupDriveFilesBodySchema = z.object({
  files: z
    .array(
      z.object({
        id: z
          .string()
          .regex(/^[a-zA-Z0-9_-]+$/)
          .max(200),
        name: z.string().max(500),
        mimeType: z.string().max(200),
      })
    )
    .min(1)
    .max(GROUP_DRIVE_PICK_MAX),
});
export type AttachGroupDriveFilesBody = z.infer<typeof attachGroupDriveFilesBodySchema>;

/** Was ein Abgleich getan hat. */
export const groupCloudSyncSummarySchema = z.object({
  /** Neu oder geändert eingelesen. */
  imported: z.number(),
  /** Aus der Quelle verschwunden und aus dem Projekt genommen. */
  removed: z.number(),
  /** Aufgeschoben (Zeitbudget) — kommt beim nächsten Abgleich. */
  pending: z.number(),
  /** Ohne lesbaren Text, zu groß oder über der Grenze. */
  skipped: z.number(),
  failed: z.number(),
});
export type GroupCloudSyncSummary = z.infer<typeof groupCloudSyncSummarySchema>;

export const groupCloudSourceSyncResponseSchema = z.object({
  success: z.literal(true),
  source: groupCloudSourceSchema,
  summary: groupCloudSyncSummarySchema,
});
export type GroupCloudSourceSyncResponse = z.infer<typeof groupCloudSourceSyncResponseSchema>;

// ── Aufgaben-Board des Projekts ────────────────────────────────────────────────

/** Eine offene Karte des Aufgaben-Boards eines Projekts. */
export const projectBoardTaskSchema = z.object({
  cardId: z.string(),
  title: z.string(),
  /** `YYYY-MM-DD` oder null. */
  dueDate: z.string().nullable(),
  /** Name der Status-Spalte, null ohne Status. */
  status: z.string().nullable(),
  /** Anzeigenamen der Zuständigen. */
  assignees: z.array(z.string()),
  /** Der anfragenden Person zugewiesen (per Profil-Id). */
  mine: z.boolean(),
});
export type ProjectBoardTask = z.infer<typeof projectBoardTaskSchema>;

/** Das verknüpfte Board samt offenen Karten, die fälligsten zuerst; `board: null` = keins. */
export const groupTaskBoardResponseSchema = z.object({
  success: z.literal(true),
  board: z.object({ id: z.string(), title: z.string() }).nullable(),
  tasks: z.array(projectBoardTaskSchema),
  /** Alle offenen Karten, auch über die gelieferten hinaus. */
  openCount: z.number().int(),
  /** Die Boards, die sich verknüpfen lassen: ins Projekt geteilt, mit Karten (kein Whiteboard). */
  boards: z.array(z.object({ id: z.string(), title: z.string() })),
});
export type GroupTaskBoardResponse = z.infer<typeof groupTaskBoardResponseSchema>;

/** Ein ins Projekt geteiltes Kanban-Board verknüpfen; `null` löst die Verknüpfung. */
export const setGroupTaskBoardBodySchema = z.object({
  boardId: z.string().guid().nullable(),
});
export type SetGroupTaskBoardBody = z.infer<typeof setGroupTaskBoardBodySchema>;
