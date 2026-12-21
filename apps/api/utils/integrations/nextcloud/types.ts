/**
 * Nextcloud Integration Type Definitions
 */

/**
 * Nextcloud share link object — the decrypted, server-side form. Never send it
 * to a client as is: it carries the share password. `toPublicShareLink` is
 * the shape for responses.
 */
export interface NextcloudShareLink {
  id: string;
  share_link: string;
  label: string | null;
  base_url: string | null;
  share_token: string | null;
  /** Password of a protected share, `null` for an open one. */
  password: string | null;
  is_active: boolean;
  /**
   * The person allows MCP clients (Claude, ChatGPT …) to read this share.
   * Off unless switched on under Einstellungen → Wolke.
   */
  mcp_enabled: boolean;
  /**
   * The person allows the Grünerator (chat and, together with `mcp_enabled`,
   * MCP) to create files and folders here and to rename or move them. Off
   * unless switched on under Einstellungen → Wolke, and only switchable on a
   * share that Nextcloud reports as editable. Nothing ever deletes.
   */
  write_enabled: boolean;
  created_at: string;
  updated_at?: string | undefined;
}

/** What responses carry instead of the password. */
export type PublicShareLink = Omit<NextcloudShareLink, 'password'> & { has_password: boolean };

/**
 * Share link validation result
 */
export interface ShareLinkValidation {
  isValid: boolean;
  shareToken?: string | undefined;
  baseUrl?: string | undefined;
  error: string | null;
}

/**
 * Share link deletion result
 */
export interface ShareLinkDeletionResult {
  success: boolean;
  deletedId: string;
}

/**
 * Usage statistics
 */
export interface UsageStats {
  totalLinks: number;
  activeLinks: number;
  inactiveLinks: number;
  oldestLink: Date | null;
  newestLink: Date | null;
}

/**
 * A share link surfaced to a user because it was shared into one of their groups.
 * The link itself belongs to a different user (sharedByUserId).
 */
export interface SharedWithUserLink {
  link: NextcloudShareLink;
  sharedByUserId: string | null;
  sharedByName: string | null;
  groupId: string;
  groupName: string;
  sharedAt: string;
}

/**
 * Share link updates
 */
export interface ShareLinkUpdates {
  share_link?: string | undefined;
  label?: string | null | undefined;
  base_url?: string | null | undefined;
  share_token?: string | null | undefined;
  /** A string sets the password, `null` removes it, absent leaves it alone. */
  password?: string | null | undefined;
  is_active?: boolean | undefined;
  mcp_enabled?: boolean | undefined;
  write_enabled?: boolean | undefined;
}
