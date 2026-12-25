/**
 * Stored form of `profiles.nextcloud_share_links`.
 *
 * Link, token and password of a share are secrets: whoever holds the link
 * reads the folder. They are stored encrypted (`*_enc`, AES-256-GCM via
 * `encryptCredential`); id, label, host and timestamps stay readable, because
 * the SQL that joins shares to groups and the dedupe by host need nothing
 * more.
 *
 * Rows written before the encryption carry `share_link`/`share_token` in
 * plain text. They are still read (F0: read old, write new); every write and
 * the boot backfill (`services/migrations/encryptWolkeShareLinks.ts`) turn
 * them into the encrypted form.
 *
 * Only with a dedicated `CREDENTIAL_ENCRYPTION_KEY`. Without it the list is
 * written in plain text, password included, as before this codec existed:
 * the `SESSION_SECRET` fallback of `encryptCredential` would make every link
 * unreadable the day the dedicated key is deployed. Once the key is there,
 * the next write and the backfill encrypt.
 */
import {
  decryptCredential,
  encryptCredential,
  hasDedicatedCredentialKey,
} from '../../validation/encryption.js';

import type { NextcloudShareLink, PublicShareLink } from './types.js';

export interface StoredShareLink {
  id: string;
  label: string | null;
  base_url: string | null;
  is_active: boolean;
  mcp_enabled?: boolean;
  write_enabled?: boolean;
  created_at: string;
  updated_at?: string | undefined;
  share_link_enc: string;
  share_token_enc: string | null;
  password_enc: string | null;
}

/** Plain-text form: rows from before the codec, and writes without a dedicated key. */
interface PlainStoredShareLink {
  id: string;
  label: string | null;
  base_url: string | null;
  is_active: boolean;
  mcp_enabled?: boolean;
  write_enabled?: boolean;
  created_at: string;
  updated_at?: string | undefined;
  share_link: string;
  share_token: string | null;
  password: string | null;
}

type RawEntry = Partial<StoredShareLink> & {
  share_link?: unknown;
  share_token?: unknown;
  password?: unknown;
};

function decryptOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? decryptCredential(value) : null;
}

function plainOrNull(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * One entry → the decrypted link. Throws when an encrypted field does not
 * decrypt (wrong key, damaged value).
 */
function decodeEntry(entry: RawEntry): NextcloudShareLink {
  const shareLink = entry.share_link_enc
    ? decryptCredential(entry.share_link_enc)
    : plainOrNull(entry.share_link);
  if (!shareLink || typeof entry.id !== 'string') {
    throw new Error('share link entry without id or link');
  }
  return {
    id: entry.id,
    share_link: shareLink,
    label: entry.label ?? null,
    base_url: entry.base_url ?? null,
    share_token: entry.share_token_enc
      ? decryptOrNull(entry.share_token_enc)
      : plainOrNull(entry.share_token),
    password: entry.password_enc ? decryptOrNull(entry.password_enc) : plainOrNull(entry.password),
    is_active: entry.is_active ?? true,
    mcp_enabled: entry.mcp_enabled === true,
    write_enabled: entry.write_enabled === true,
    created_at: entry.created_at ?? new Date(0).toISOString(),
    ...(entry.updated_at ? { updated_at: entry.updated_at } : {}),
  };
}

/**
 * The column value → decrypted links, plus the raw entries that did not
 * decode. An unreadable entry is logged and left out of `links`: one damaged
 * entry must not take every other connection of the person down. Writers
 * hand `unreadable` back to `encodeShareLinks` so it survives the write.
 */
export function decodeShareLinksWithRest(raw: unknown): {
  links: NextcloudShareLink[];
  unreadable: unknown[];
} {
  const links: NextcloudShareLink[] = [];
  const unreadable: unknown[] = [];
  if (!Array.isArray(raw)) return { links, unreadable };
  for (const entry of raw as RawEntry[]) {
    try {
      links.push(decodeEntry(entry));
    } catch (error) {
      unreadable.push(entry);
      console.error('[NextcloudShareManager] Skipping unreadable share link entry', {
        id: typeof entry?.id === 'string' ? entry.id : null,
        error: (error as Error).message,
      });
    }
  }
  return { links, unreadable };
}

export function decodeShareLinks(raw: unknown): NextcloudShareLink[] {
  return decodeShareLinksWithRest(raw).links;
}

/**
 * Decrypted links → the column value. Only the encrypted form is written.
 *
 * Entries `decodeShareLinksWithRest` could not read are not in `links` and
 * would be lost on this write. `keep` hands them back unchanged: a key that
 * fails today may be the right one again after a misconfigured deploy.
 */
export function encodeShareLinks(links: NextcloudShareLink[], keep: unknown[] = []): unknown[] {
  if (!hasDedicatedCredentialKey()) {
    const plain: PlainStoredShareLink[] = links.map((link) => ({
      id: link.id,
      label: link.label,
      base_url: link.base_url,
      is_active: link.is_active,
      mcp_enabled: link.mcp_enabled,
      write_enabled: link.write_enabled,
      created_at: link.created_at,
      ...(link.updated_at ? { updated_at: link.updated_at } : {}),
      share_link: link.share_link,
      share_token: link.share_token,
      password: link.password,
    }));
    return [...plain, ...keep];
  }
  const encoded: StoredShareLink[] = links.map((link) => ({
    id: link.id,
    label: link.label,
    base_url: link.base_url,
    is_active: link.is_active,
    mcp_enabled: link.mcp_enabled,
    write_enabled: link.write_enabled,
    created_at: link.created_at,
    ...(link.updated_at ? { updated_at: link.updated_at } : {}),
    share_link_enc: encryptCredential(link.share_link),
    share_token_enc: link.share_token ? encryptCredential(link.share_token) : null,
    password_enc: link.password ? encryptCredential(link.password) : null,
  }));
  return [...encoded, ...keep];
}

/** True when the column still holds an entry with a plain-text link or token. */
export function hasPlaintextEntries(raw: unknown): boolean {
  return (
    Array.isArray(raw) &&
    (raw as RawEntry[]).some(
      (entry) =>
        typeof entry?.share_link === 'string' ||
        typeof entry?.share_token === 'string' ||
        typeof entry?.password === 'string'
    )
  );
}

/** The shape every response carries: no password, only whether there is one. */
export function toPublicShareLink(link: NextcloudShareLink): PublicShareLink {
  const { password, ...rest } = link;
  return { ...rest, has_password: Boolean(password) };
}
