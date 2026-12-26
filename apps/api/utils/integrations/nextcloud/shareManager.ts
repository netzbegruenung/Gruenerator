/**
 * Nextcloud Share Manager
 * Manages Nextcloud share links for users
 */

import { randomUUID } from 'node:crypto';

import { checkCloudShareLink } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';

import { decodeShareLinks, decodeShareLinksWithRest, encodeShareLinks } from './linkCodec.js';

import type {
  NextcloudShareLink,
  ShareLinkValidation,
  UsageStats,
  ShareLinkUpdates,
  SharedWithUserLink,
} from './types.js';

export class NextcloudShareManager {
  /**
   * Get PostgreSQL instance
   */
  private static async getPostgres() {
    const postgres = getPostgresInstance();
    await postgres.ensureInitialized();
    return postgres;
  }

  /**
   * Die EINE Stelle, an der `profiles.nextcloud_share_links` geändert wird.
   *
   * Die Liste liegt als JSONB in einer Spalte, jede Änderung ist also ein
   * Lesen-Ändern-Schreiben über das ganze Array. Ohne Sperre verliert von zwei
   * gleichzeitigen Änderungen eine ihren Schreibvorgang — und seit der Chat
   * über `add_connection` eine zweite Tür neben der Einstellungsseite hat, ist
   * „gleichzeitig" kein Gedankenspiel mehr (#3037).
   *
   * `FOR UPDATE` sperrt die Profilzeile bis zum COMMIT: die zweite Anfrage
   * wartet und liest danach den bereits geschriebenen Stand, statt auf einem
   * veralteten aufzubauen. Der Ertrag hängt daran, dass wirklich JEDER
   * Schreiber hier durchgeht — ein vierter, der wieder selbst liest und
   * schreibt, hebt die Sperre für alle auf.
   */
  private static async mutateLinks<T>(
    userId: string,
    mutate: (links: NextcloudShareLink[]) => { links: NextcloudShareLink[]; result: T }
  ): Promise<T> {
    const postgres = await this.getPostgres();
    return postgres.transaction(async (client) => {
      const profile = await postgres.transactionQueryOne(
        client,
        'SELECT nextcloud_share_links FROM profiles WHERE id = $1 FOR UPDATE',
        [userId]
      );
      if (!profile) {
        throw new Error('Profile not found');
      }

      // Gelesen wird entschlüsselt, geschrieben nur verschlüsselt — jede
      // Änderung zieht damit auch Klartext-Altzeilen der Person nach
      // (`linkCodec.ts`). Unlesbare Einträge gehen unverändert zurück.
      const decoded = decodeShareLinksWithRest(profile.nextcloud_share_links);
      const { links, result } = mutate(decoded.links);

      await postgres.transactionExec(
        client,
        'UPDATE profiles SET nextcloud_share_links = $1 WHERE id = $2',
        [JSON.stringify(encodeShareLinks(links, decoded.unreadable)), userId]
      );
      return result;
    });
  }

  /**
   * Schreibt die Liste unverändert zurück — und damit verschlüsselt. Für den
   * Start-Backfill (`services/migrations/encryptWolkeShareLinks.ts`), unter
   * derselben Sperre wie jeder andere Schreiber.
   */
  static async reencryptShareLinks(userId: string): Promise<void> {
    await this.mutateLinks(userId, (links) => ({ links, result: null }));
  }

  /**
   * Save a new Nextcloud share link for a user
   */
  static async saveShareLink(
    userId: string,
    shareLink: string,
    label: string = '',
    baseUrl: string = '',
    shareToken: string = '',
    password: string | null = null
  ): Promise<NextcloudShareLink> {
    try {
      console.log('[NextcloudShareManager] Saving Nextcloud share link', { userId, label });

      // Validate inputs
      if (!userId) {
        throw new Error('User ID is required');
      }

      if (!shareLink) {
        throw new Error('Share link is required');
      }

      // Die Duplikatsprüfung gehört INNERHALB der Sperre: davor gelesen wäre
      // sie genau das Rennen, das sie verhindern soll.
      const newLink = await this.mutateLinks(userId, (currentLinks) => {
        if (currentLinks.some((link) => link.share_link === shareLink)) {
          throw new Error('This share link is already saved');
        }

        const link: NextcloudShareLink = {
          // Zeitstempel als ID waren rat- und aufzählbar, und zwei Links in
          // derselben Millisekunde teilten sich einen Fremdschlüssel (#3037).
          // Bestandsdaten behalten ihre alte ID: die Spalten sind TEXT und
          // jeder Vergleich ist ein Stringvergleich, neue IDs sind also rein
          // additiv und brauchen keine Migration.
          id: randomUUID(),
          share_link: shareLink,
          label: label || null,
          base_url: baseUrl || null,
          share_token: shareToken || null,
          password: password || null,
          is_active: true,
          mcp_enabled: false,
          write_enabled: false,
          created_at: new Date().toISOString(),
        };

        return { links: [...currentLinks, link], result: link };
      });

      console.log('[NextcloudShareManager] Share link saved successfully', {
        shareLinkId: newLink.id,
      });
      return newLink;
    } catch (error) {
      console.error('[NextcloudShareManager] Error in saveShareLink', {
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Den gespeicherten Link zu dieser Freigabe liefern oder ihn anlegen. Für
   * Oberflächen, die einen eingefügten Link direkt verwenden (Notebook-Hub),
   * statt ihn erst in den Einstellungen speichern zu lassen. Gleich ist, was
   * denselben Token auf demselben Host trägt — ein zweites Einfügen mit
   * anderem Pfad oder Schrägstrich legt keinen zweiten Eintrag an.
   */
  static async findOrSaveShareLink(userId: string, shareLink: string): Promise<NextcloudShareLink> {
    const validation = this.validateShareLink(shareLink);
    if (!validation.isValid) {
      throw new Error(validation.error ?? 'Invalid Nextcloud share link format');
    }
    const trimmed = shareLink.trim();
    return this.mutateLinks(userId, (currentLinks) => {
      const existing = currentLinks.find(
        (link) =>
          link.share_link === trimmed ||
          (link.share_token === validation.shareToken && link.base_url === validation.baseUrl)
      );
      if (existing) return { links: currentLinks, result: existing };

      const link: NextcloudShareLink = {
        id: randomUUID(),
        share_link: trimmed,
        label: null,
        base_url: validation.baseUrl || null,
        share_token: validation.shareToken || null,
        password: null,
        is_active: true,
        mcp_enabled: false,
        write_enabled: false,
        created_at: new Date().toISOString(),
      };
      return { links: [...currentLinks, link], result: link };
    });
  }

  /**
   * Get all share links for a user
   */
  static async getShareLinks(userId: string): Promise<NextcloudShareLink[]> {
    try {
      console.log('[NextcloudShareManager] Getting share links for user', { userId });

      if (!userId) {
        throw new Error('User ID is required');
      }

      const postgres = await this.getPostgres();

      const profile = await postgres.queryOne(
        'SELECT nextcloud_share_links FROM profiles WHERE id = $1',
        [userId],
        { table: 'profiles' }
      );

      const shareLinks = decodeShareLinks(profile?.nextcloud_share_links);

      // Sort by created_at descending (newest first)
      const sortedLinks = shareLinks.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      console.log('[NextcloudShareManager] Retrieved share links', {
        userId,
        count: sortedLinks.length,
      });
      return sortedLinks;
    } catch (error) {
      console.error('[NextcloudShareManager] Error in getShareLinks', {
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Get a specific share link by ID
   */
  static async getShareLinkById(userId: string, shareLinkId: string): Promise<NextcloudShareLink> {
    try {
      console.log('[NextcloudShareManager] Getting share link by ID', { userId, shareLinkId });

      if (!userId || !shareLinkId) {
        throw new Error('User ID and share link ID are required');
      }

      const postgres = await this.getPostgres();

      const profile = await postgres.queryOne(
        'SELECT nextcloud_share_links FROM profiles WHERE id = $1',
        [userId],
        { table: 'profiles' }
      );

      const shareLinks = decodeShareLinks(profile?.nextcloud_share_links);
      const shareLink = shareLinks.find((link: NextcloudShareLink) => link.id === shareLinkId);

      if (!shareLink) {
        throw new Error('Share link not found');
      }

      return shareLink;
    } catch (error) {
      console.error('[NextcloudShareManager] Error in getShareLinkById', {
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Update a share link
   */
  static async updateShareLink(
    userId: string,
    shareLinkId: string,
    updates: ShareLinkUpdates
  ): Promise<NextcloudShareLink> {
    try {
      console.log('[NextcloudShareManager] Updating share link', {
        userId,
        shareLinkId,
        fields: Object.keys(updates),
      });

      if (!userId || !shareLinkId) {
        throw new Error('User ID and share link ID are required');
      }

      const updatedLink = await this.mutateLinks(userId, (currentLinks) => {
        const linkIndex = currentLinks.findIndex((link) => link.id === shareLinkId);
        if (linkIndex === -1) {
          throw new Error('Share link not found or no permission to update');
        }

        const originalLink = currentLinks[linkIndex];
        const link: NextcloudShareLink = {
          ...originalLink,
          share_link: updates.share_link != null ? updates.share_link : originalLink.share_link,
          label: updates.label != null ? updates.label : originalLink.label,
          base_url: updates.base_url != null ? updates.base_url : originalLink.base_url,
          share_token: updates.share_token != null ? updates.share_token : originalLink.share_token,
          // `null` entfernt das Passwort, fehlend lässt es stehen.
          password:
            updates.password === undefined ? originalLink.password : updates.password || null,
          is_active: updates.is_active != null ? updates.is_active : originalLink.is_active,
          mcp_enabled: updates.mcp_enabled != null ? updates.mcp_enabled : originalLink.mcp_enabled,
          // Ein anderer Link ist eine andere Freigabe: das Schreibrecht galt der alten.
          write_enabled:
            updates.share_link != null && updates.share_link !== originalLink.share_link
              ? false
              : (updates.write_enabled ?? originalLink.write_enabled),
          updated_at: new Date().toISOString(),
        };

        const links = [...currentLinks];
        links[linkIndex] = link;
        return { links, result: link };
      });

      console.log('[NextcloudShareManager] Share link updated successfully', {
        shareLinkId: updatedLink.id,
      });
      return updatedLink;
    } catch (error) {
      console.error('[NextcloudShareManager] Error in updateShareLink', {
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * Replaces the link of a connection (expired, or shared again as editable)
   * and keeps everything the person set on it: id, name, KI-Freigabe and, over
   * the id, the projects. Writing survives only if the new link allows it.
   */
  static async renewShareLink(
    userId: string,
    shareLinkId: string,
    renewed: Pick<NextcloudShareLink, 'share_link' | 'base_url' | 'share_token' | 'password'> & {
      canWrite: boolean;
    }
  ): Promise<{ link: NextcloudShareLink; writeRevoked: boolean }> {
    const { canWrite, ...access } = renewed;
    return this.mutateLinks(userId, (currentLinks) => {
      const current = currentLinks.find((link) => link.id === shareLinkId);
      if (!current) throw new Error('Share link not found or no permission to update');
      if (
        currentLinks.some(
          (link) => link.id !== shareLinkId && link.share_link === access.share_link
        )
      ) {
        throw new Error('This share link is already saved');
      }
      const link: NextcloudShareLink = {
        ...current,
        ...access,
        is_active: true,
        write_enabled: current.write_enabled && canWrite,
        updated_at: new Date().toISOString(),
      };
      return {
        links: currentLinks.map((entry) => (entry.id === shareLinkId ? link : entry)),
        result: { link, writeRevoked: current.write_enabled && !canWrite },
      };
    });
  }

  /**
   * Removes a connection and returns it, decrypted, for the undo. The project
   * shares have no FK to it: `services/files/wolkeDisconnect.ts` takes both.
   */
  static async removeShareLink(userId: string, shareLinkId: string): Promise<NextcloudShareLink> {
    return this.mutateLinks(userId, (currentLinks) => {
      const removed = currentLinks.find((link) => link.id === shareLinkId);
      if (!removed) throw new Error('Share link not found or no permission to delete');
      return { links: currentLinks.filter((link) => link.id !== shareLinkId), result: removed };
    });
  }

  /** Puts a removed connection back as it was, same id and settings. */
  static async reinsertShareLink(
    userId: string,
    link: NextcloudShareLink
  ): Promise<NextcloudShareLink> {
    return this.mutateLinks(userId, (currentLinks) => {
      if (
        currentLinks.some((entry) => entry.id === link.id || entry.share_link === link.share_link)
      ) {
        throw new Error('This share link is already saved');
      }
      return { links: [...currentLinks, link], result: link };
    });
  }

  /**
   * Validate share link format
   */
  static validateShareLink(shareLink: string): ShareLinkValidation {
    const check = checkCloudShareLink(shareLink);
    if (check.ok) {
      return {
        isValid: true,
        shareToken: check.parsed.shareToken,
        baseUrl: check.parsed.baseUrl,
        error: null,
      };
    }
    // The parse lives in @gruenerator/shared; the wording stays here, because
    // this surface answers in English and the web one in German.
    const errors: Record<typeof check.problem, string> = {
      empty: 'Share link is required and must be a string',
      not_a_url: 'Invalid URL format',
      no_share_token: 'Invalid Nextcloud share link format',
    };
    return { isValid: false, error: errors[check.problem] };
  }

  /**
   * Get usage statistics for a user
   */
  static async getUsageStats(userId: string): Promise<UsageStats> {
    try {
      console.log('[NextcloudShareManager] Getting usage stats for user', { userId });

      if (!userId) {
        throw new Error('User ID is required');
      }

      const postgres = await this.getPostgres();

      const profile = await postgres.queryOne(
        'SELECT nextcloud_share_links FROM profiles WHERE id = $1',
        [userId],
        { table: 'profiles' }
      );

      const shareLinks = decodeShareLinks(profile?.nextcloud_share_links);

      const stats: UsageStats = {
        totalLinks: shareLinks.length,
        activeLinks: shareLinks.filter((link: NextcloudShareLink) => link.is_active).length,
        inactiveLinks: shareLinks.filter((link: NextcloudShareLink) => !link.is_active).length,
        oldestLink:
          shareLinks.length > 0
            ? new Date(
                Math.min(
                  ...shareLinks.map((link: NextcloudShareLink) =>
                    new Date(link.created_at).getTime()
                  )
                )
              )
            : null,
        newestLink:
          shareLinks.length > 0
            ? new Date(
                Math.max(
                  ...shareLinks.map((link: NextcloudShareLink) =>
                    new Date(link.created_at).getTime()
                  )
                )
              )
            : null,
      };

      return stats;
    } catch (error) {
      console.error('[NextcloudShareManager] Error in getUsageStats', {
        error: (error as Error).message,
      });
      throw error;
    }
  }

  /**
   * List Wolke share links that other users have shared into one of this user's groups.
   * The actual link payload lives in the owner's profiles.nextcloud_share_links JSONB,
   * so we join group_content_shares → profiles by (shared_by_user_id) and extract
   * the matching element from the owner's array by content_id.
   */
  static async listLinksSharedWithUser(userId: string): Promise<SharedWithUserLink[]> {
    if (!userId) {
      throw new Error('User ID is required');
    }

    const postgres = await this.getPostgres();

    const rows = await postgres.query<{
      content_id: string;
      shared_at: string;
      shared_by_user_id: string | null;
      group_id: string;
      group_name: string;
      owner_display_name: string | null;
      owner_first_name: string | null;
      owner_links: unknown;
    }>(
      `SELECT
         gcs.content_id,
         gcs.shared_at,
         gcs.shared_by_user_id,
         gcs.group_id,
         g.name AS group_name,
         owner.display_name AS owner_display_name,
         owner.first_name AS owner_first_name,
         owner.nextcloud_share_links AS owner_links
       FROM group_content_shares gcs
       JOIN group_memberships gm ON gm.group_id = gcs.group_id
       JOIN groups g ON g.id = gcs.group_id AND g.deleted_at IS NULL
       LEFT JOIN profiles owner ON owner.id = gcs.shared_by_user_id
       WHERE gcs.content_type = 'nextcloud_share_link'
         AND gm.user_id = $1
         AND gcs.shared_by_user_id IS NOT NULL
         AND gcs.shared_by_user_id <> $1
         AND EXISTS (
           SELECT 1 FROM group_memberships sharer
            WHERE sharer.group_id = gcs.group_id AND sharer.user_id = gcs.shared_by_user_id
         )
       ORDER BY gcs.shared_at DESC`,
      [userId],
      { table: 'group_content_shares' }
    );

    const result: SharedWithUserLink[] = [];
    for (const row of rows ?? []) {
      const links = decodeShareLinks(row.owner_links);
      const link = links.find((l) => l.id === row.content_id);
      // If the owner deleted the link but the group_content_shares row still
      // exists, `disconnectShareLink` should have removed it. Skip
      // dangling rows defensively rather than throwing here.
      if (!link) continue;
      result.push({
        link,
        sharedByUserId: row.shared_by_user_id,
        sharedByName: row.owner_display_name ?? row.owner_first_name ?? null,
        groupId: row.group_id,
        groupName: row.group_name,
        sharedAt: row.shared_at,
      });
    }
    return result;
  }

  /**
   * Eine Verbindung, die diese Person nutzen darf: eigene oder in eines ihrer
   * Projekte geteilte. Für Prüfungen, die das gespeicherte Passwort brauchen,
   * das nie zum Client geht.
   */
  static async findAccessibleShareLink(
    userId: string,
    shareLinkId: string
  ): Promise<NextcloudShareLink | null> {
    const own = (await this.getShareLinks(userId)).find((link) => link.id === shareLinkId);
    if (own) return own;
    const shared = await this.listLinksSharedWithUser(userId);
    return shared.find((entry) => entry.link.id === shareLinkId)?.link ?? null;
  }

  /**
   * List the groups that a given share link is currently shared with.
   * Used by the "Share with group" dialog to render the existing shares.
   */
  static async listGroupSharesForLink(
    userId: string,
    shareLinkId: string
  ): Promise<Array<{ groupId: string; groupName: string; sharedAt: string }>> {
    if (!userId || !shareLinkId) {
      throw new Error('User ID and share link ID are required');
    }
    const postgres = await this.getPostgres();
    const rows = await postgres.query<{
      group_id: string;
      group_name: string;
      shared_at: string;
    }>(
      `SELECT gcs.group_id, g.name AS group_name, gcs.shared_at
       FROM group_content_shares gcs
       JOIN groups g ON g.id = gcs.group_id AND g.deleted_at IS NULL
       JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id = gcs.shared_by_user_id
       WHERE gcs.content_type = 'nextcloud_share_link'
         AND gcs.content_id = $1
         AND gcs.shared_by_user_id = $2
       ORDER BY gcs.shared_at DESC`,
      [shareLinkId, userId],
      { table: 'group_content_shares' }
    );
    return (rows ?? []).map((r) => ({
      groupId: r.group_id,
      groupName: r.group_name,
      sharedAt: r.shared_at,
    }));
  }
}

export default NextcloudShareManager;
