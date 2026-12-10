/**
 * ts-rest contract for public-group discovery + admin-moderated join requests.
 *
 * Additive to the legacy raw group routes (apps/api/routes/auth/groups/*).
 * These six endpoints are the new public-groups feature; the existing group
 * CRUD / membership / content-sharing / avatar routes remain on the legacy
 * router. All routes require auth — `requireAuth` is applied at the
 * `/api/auth/groups` prefix in routes.ts.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  attachGroupDriveFilesBodySchema,
  attachGroupWolkeFolderBodySchema,
  contentPermissionsBodySchema,
  groupCloudSourceSyncResponseSchema,
  groupCloudSourcesResponseSchema,
  createGroupBodySchema,
  createGroupShareCommentBodySchema,
  deleteContentBodySchema,
  discoverGroupsResponseSchema,
  groupContentResponseSchema,
  groupCreateResponseSchema,
  groupDetailsResponseSchema,
  groupInstructionsBodySchema,
  groupInstructionsResponseSchema,
  groupErrorResponseSchema,
  groupLinkBodySchema,
  groupLinkResponseSchema,
  groupMembersResponseSchema,
  groupMuteResponseSchema,
  groupEmailNotificationsResponseSchema,
  groupSeenResponseSchema,
  groupViewPrefsResponseSchema,
  groupOkResponseSchema,
  groupResolveResponseSchema,
  groupShareCommentResponseSchema,
  groupShareCommentsResponseSchema,
  groupSuccessResponseSchema,
  groupTaskBoardResponseSchema,
  groupVisibilityResponseSchema,
  groupVorlagenResponseSchema,
  setGroupTaskBoardBodySchema,
  updateGroupPostBodySchema,
  updateGroupShareBodySchema,
  inviteToGroupBodySchema,
  inviteToGroupResponseSchema,
  regenerateJoinTokenResponseSchema,
  joinByTokenBodySchema,
  joinGroupResponseSchema,
  joinRequestsResponseSchema,
  listUserGroupsResponseSchema,
  memberRoleBodySchema,
  requestToJoinResponseSchema,
  setGroupArchivedBodySchema,
  setGroupMuteBodySchema,
  setGroupEmailNotificationsBodySchema,
  setGroupViewPrefsBodySchema,
  setGroupVisibilityBodySchema,
  shareContentBodySchema,
  unshareContentBodySchema,
  updateGroupInfoBodySchema,
  updateGroupNameBodySchema,
  verifyTokenResponseSchema,
} from '../schemas/groups.js';

const c = initContract();

export const groupsContract = c.router({
  /**
   * GET /api/auth/groups/discover
   * Public groups the caller can see (audience-filtered by locale), excluding
   * groups they already belong to. Each is annotated with the caller's
   * current request_status.
   */
  discoverPublicGroups: {
    method: 'GET',
    path: '/api/auth/groups/discover',
    responses: {
      200: discoverGroupsResponseSchema,
      401: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'List discoverable public groups for the authenticated user',
  },

  /**
   * PUT /api/auth/groups/:groupId/visibility
   * Admin toggles discoverability + audience.
   */
  setVisibility: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/visibility',
    pathParams: z.object({ groupId: z.string() }),
    body: setGroupVisibilityBodySchema,
    responses: {
      200: groupVisibilityResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Set group public visibility and audience (admin)',
  },

  /**
   * POST /api/auth/groups/:groupId/join-requests
   * A user requests to join a public group. Idempotent on an existing pending
   * request (409).
   */
  requestToJoin: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/join-requests',
    pathParams: z.object({ groupId: z.string() }),
    body: c.noBody(),
    responses: {
      201: requestToJoinResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      409: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Request to join a public group',
  },

  /**
   * GET /api/auth/groups/:groupId/join-requests
   * Admin lists pending join requests for a group.
   */
  listJoinRequests: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/join-requests',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: joinRequestsResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'List pending join requests for a group (admin)',
  },

  /**
   * POST /api/auth/groups/:groupId/join-requests/:requestId/approve
   * Admin approves a pending request → creates membership.
   */
  approveJoinRequest: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/join-requests/:requestId/approve',
    pathParams: z.object({ groupId: z.string(), requestId: z.string() }),
    body: c.noBody(),
    responses: {
      200: groupSuccessResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Approve a join request (admin)',
  },

  /**
   * POST /api/auth/groups/:groupId/join-requests/:requestId/deny
   * Admin denies a pending request.
   */
  denyJoinRequest: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/join-requests/:requestId/deny',
    pathParams: z.object({ groupId: z.string(), requestId: z.string() }),
    body: c.noBody(),
    responses: {
      200: groupSuccessResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Deny a join request (admin)',
  },

  // ── Core group CRUD / membership / links (migrated from legacy raw routes) ──

  listUserGroups: {
    method: 'GET',
    path: '/api/auth/groups',
    responses: {
      200: listUserGroupsResponseSchema,
      401: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'List the groups the authenticated user belongs to',
  },

  /**
   * GET /api/auth/groups/resolve/:slugOrId
   * Resolve a Notion-style slug (`<name>-<suffix>`) or raw UUID to the group's
   * canonical id. Membership is enforced downstream by /details, so this only
   * needs auth. Distinct path segment from /:groupId so there's no collision.
   */
  resolveGroup: {
    method: 'GET',
    path: '/api/auth/groups/resolve/:slugOrId',
    pathParams: z.object({ slugOrId: z.string() }),
    responses: {
      200: groupResolveResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Resolve a group slug or UUID to its canonical id',
  },

  createGroup: {
    method: 'POST',
    path: '/api/auth/groups',
    body: createGroupBodySchema,
    responses: {
      200: groupCreateResponseSchema,
      401: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Create a new group',
  },

  deleteGroup: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupSuccessResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Delete a group (creator/admin)',
  },

  getDetails: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/details',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupDetailsResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Get group details + the caller membership',
  },

  updateInfo: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/info',
    pathParams: z.object({ groupId: z.string() }),
    body: updateGroupInfoBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Update group name/description/settings (admin)',
  },

  updateName: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/name',
    pathParams: z.object({ groupId: z.string() }),
    body: updateGroupNameBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Update group name (legacy)',
  },

  verifyToken: {
    method: 'GET',
    path: '/api/auth/groups/verify-token/:joinToken',
    pathParams: z.object({ joinToken: z.string() }),
    responses: {
      200: verifyTokenResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Verify a join token',
  },

  joinByToken: {
    method: 'POST',
    path: '/api/auth/groups/join',
    body: joinByTokenBodySchema,
    responses: {
      200: joinGroupResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Join a group via token',
  },

  invite: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/invite',
    pathParams: z.object({ groupId: z.string() }),
    body: inviteToGroupBodySchema,
    responses: {
      200: inviteToGroupResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Invite people to a group by email',
  },

  regenerateJoinToken: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/join-token',
    pathParams: z.object({ groupId: z.string() }),
    body: c.noBody(),
    responses: {
      200: regenerateJoinTokenResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Replace the invite link of a project (admins only)',
  },

  leaveGroup: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/members/self',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Leave a group (non-creator)',
  },

  /**
   * PUT /api/auth/groups/:groupId/mute
   * The caller mutes/unmutes their own email + push notifications for this
   * group. In-app notifications are unaffected. Operates on the caller's own
   * membership — no admin rights required.
   */
  setGroupMute: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/mute',
    pathParams: z.object({ groupId: z.string() }),
    body: setGroupMuteBodySchema,
    responses: {
      200: groupMuteResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Mute or unmute the caller notifications for a group',
  },

  /**
   * PUT /api/auth/groups/:groupId/email-notifications
   * The caller picks which of this project's notifications reach them by email
   * ('all' | 'mentions' | 'none'). Supersedes `setGroupMute`, which stays for
   * shipped mobile binaries. Own membership only — no admin rights required.
   */
  setGroupEmailNotifications: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/email-notifications',
    pathParams: z.object({ groupId: z.string() }),
    body: setGroupEmailNotificationsBodySchema,
    responses: {
      200: groupEmailNotificationsResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Set which project notifications the caller receives by email',
  },

  /**
   * PUT /api/auth/groups/:groupId/seen
   * Marks the project as seen now (`last_seen_at`) and reads this project's
   * notifications except personal @-mentions. Own membership only.
   */
  markGroupSeen: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/seen',
    pathParams: z.object({ groupId: z.string() }),
    body: z.object({}),
    responses: {
      200: groupSeenResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Mark a project as seen by the caller',
  },

  /**
   * PUT /api/auth/groups/:groupId/view-prefs
   * The caller's own project view: hidden sidebar cards and start view.
   */
  setGroupViewPrefs: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/view-prefs',
    pathParams: z.object({ groupId: z.string() }),
    body: setGroupViewPrefsBodySchema,
    responses: {
      200: groupViewPrefsResponseSchema,
      401: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Set the caller project view preferences',
  },

  listMembers: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/members',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupMembersResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'List group members',
  },

  updateMemberRole: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/members/:memberId/role',
    pathParams: z.object({ groupId: z.string(), memberId: z.string() }),
    body: memberRoleBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Change a member role (admin)',
  },

  setGroupArchived: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/archive',
    pathParams: z.object({ groupId: z.string() }),
    body: setGroupArchivedBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Archive or restore a project (admin, not the system project)',
  },

  removeMember: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/members/:memberId',
    pathParams: z.object({ groupId: z.string(), memberId: z.string() }),
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Remove another member from a group (admin)',
  },

  addLink: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/links',
    pathParams: z.object({ groupId: z.string() }),
    body: groupLinkBodySchema,
    responses: {
      200: groupLinkResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Add a group link (admin)',
  },

  updateLink: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/links/:linkId',
    pathParams: z.object({ groupId: z.string(), linkId: z.string() }),
    body: groupLinkBodySchema,
    responses: {
      200: groupLinkResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Update a group link (admin)',
  },

  deleteLink: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/links/:linkId',
    pathParams: z.object({ groupId: z.string(), linkId: z.string() }),
    responses: {
      200: groupOkResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Delete a group link (admin)',
  },

  // ── Content sharing (migrated from legacy groupContent.ts) ──────────────────

  shareContent: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/share',
    pathParams: z.object({ groupId: z.string() }),
    body: shareContentBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Share content with a group',
  },

  unshareContent: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/share',
    pathParams: z.object({ groupId: z.string() }),
    body: unshareContentBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Unshare content shared by the caller',
  },

  listGroupContent: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/content',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupContentResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'List all content shared with a group',
  },

  updateContentPermissions: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/content/:contentId/permissions',
    pathParams: z.object({ groupId: z.string(), contentId: z.string() }),
    body: contentPermissionsBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Update permissions on shared content (admin or sharer)',
  },

  removeGroupContent: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/content/:contentId',
    pathParams: z.object({ groupId: z.string(), contentId: z.string() }),
    body: deleteContentBodySchema,
    responses: {
      200: groupSuccessResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Remove content from a group (admin or sharer)',
  },

  listGroupVorlagen: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/vorlagen',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupVorlagenResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'List tag-matched templates for a group',
  },

  // ── Feed: pin/note, comments per share ────────────────────────────────────

  updateGroupShare: {
    method: 'PATCH',
    path: '/api/auth/groups/:groupId/shares/:shareId',
    pathParams: z.object({ groupId: z.string(), shareId: z.string().guid() }),
    body: updateGroupShareBodySchema,
    responses: {
      200: groupOkResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Pin/unpin a share (admin) or edit its note (admin or sharer)',
  },

  listGroupShareComments: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/shares/:shareId/comments',
    pathParams: z.object({ groupId: z.string(), shareId: z.string().guid() }),
    responses: {
      200: groupShareCommentsResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'List comments on a shared item',
  },

  createGroupShareComment: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/shares/:shareId/comments',
    pathParams: z.object({ groupId: z.string(), shareId: z.string().guid() }),
    body: createGroupShareCommentBodySchema,
    responses: {
      201: groupShareCommentResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Comment on a shared item',
  },

  deleteGroupShareComment: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/shares/:shareId/comments/:commentId',
    pathParams: z.object({
      groupId: z.string(),
      shareId: z.string().guid(),
      commentId: z.string().guid(),
    }),
    responses: {
      200: groupOkResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Delete a comment (author or admin)',
  },

  // ── Feed: eigene Beiträge (Anlegen + Dateien: Express, Multipart) ─────────

  updateGroupPost: {
    method: 'PATCH',
    path: '/api/auth/groups/:groupId/posts/:postId',
    pathParams: z.object({ groupId: z.string(), postId: z.string().guid() }),
    body: updateGroupPostBodySchema,
    responses: {
      200: groupOkResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Edit the text of a feed post (author only)',
  },

  deleteGroupPost: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/posts/:postId',
    pathParams: z.object({ groupId: z.string(), postId: z.string().guid() }),
    responses: {
      200: groupOkResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Delete a feed post with its files, pin and comments (author or admin)',
  },

  getGroupInstructions: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/instructions',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupInstructionsResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Read the Projekt instructions (members)',
  },

  setGroupInstructions: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/instructions',
    pathParams: z.object({ groupId: z.string() }),
    body: groupInstructionsBodySchema,
    responses: {
      200: groupInstructionsResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Write the Projekt instructions (Projekt admins; empty text removes them)',
  },
  listGroupCloudSources: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/cloud-sources',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupCloudSourcesResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary:
      'List the Wolke folders and Drive selections synced into a Projekt (members; experimental)',
  },

  attachGroupWolkeFolder: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/cloud-sources/wolke',
    pathParams: z.object({ groupId: z.string() }),
    body: attachGroupWolkeFolderBodySchema,
    responses: {
      200: groupCloudSourceSyncResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      409: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary:
      'Attach a Wolke folder (share link) as Projekt knowledge and run a first sync (admins)',
  },

  attachGroupDriveFiles: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/cloud-sources/google-drive',
    pathParams: z.object({ groupId: z.string() }),
    body: attachGroupDriveFilesBodySchema,
    responses: {
      200: groupCloudSourceSyncResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Add Google Drive files picked in the Google Picker as Projekt knowledge (admins)',
  },

  syncGroupCloudSource: {
    method: 'POST',
    path: '/api/auth/groups/:groupId/cloud-sources/:sourceId/sync',
    pathParams: z.object({ groupId: z.string(), sourceId: z.string().guid() }),
    body: c.noBody(),
    responses: {
      200: groupCloudSourceSyncResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Sync an attached Wolke folder or Drive selection now (admins)',
  },

  detachGroupCloudSource: {
    method: 'DELETE',
    path: '/api/auth/groups/:groupId/cloud-sources/:sourceId',
    pathParams: z.object({ groupId: z.string(), sourceId: z.string().guid() }),
    responses: {
      200: groupOkResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      404: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary:
      'Detach a synced source; its files leave the Projekt, the source is untouched (admins)',
  },

  getGroupTaskBoard: {
    method: 'GET',
    path: '/api/auth/groups/:groupId/task-board',
    pathParams: z.object({ groupId: z.string() }),
    responses: {
      200: groupTaskBoardResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'The linked task board of a Projekt with its open cards, most urgent first (members)',
  },

  setGroupTaskBoard: {
    method: 'PUT',
    path: '/api/auth/groups/:groupId/task-board',
    pathParams: z.object({ groupId: z.string() }),
    body: setGroupTaskBoardBodySchema,
    responses: {
      200: groupOkResponseSchema,
      400: groupErrorResponseSchema,
      401: groupErrorResponseSchema,
      403: groupErrorResponseSchema,
      500: groupErrorResponseSchema,
    },
    summary: 'Link a kanban board shared into the Projekt as its task board, or unlink (admins)',
  },
});
