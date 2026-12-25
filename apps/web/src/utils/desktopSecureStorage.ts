/**
 * Desktop Secure Storage Wrapper
 *
 * The desktop app keeps the session in a file it alone picks (`session.rs`); the page
 * hands over contents, never a path. Outside Tauri (for development) it is localStorage.
 *
 * The file is `auth.json` in the app's data directory:
 * - macOS: ~/Library/Application Support/de.gruenerator.desktop/
 * - Windows: %APPDATA%/de.gruenerator.desktop/
 * - Linux: ~/.local/share/de.gruenerator.desktop/
 *
 * Bearer model: a single opaque Better Auth session `token` (no refresh token)
 * plus the user and a hard-expiry timestamp.
 */

import { isDesktopApp } from './platform';

interface StoredUser {
  id: string;
  email?: string;
  display_name?: string;
  avatar_robot_id?: number;
  keycloak_id?: string | null;
  locale?: string;
  [key: string]: unknown;
}

/** The file's keys, see `Session` in `session.rs`. */
interface SessionFile {
  access_token: string | null;
  user: StoredUser | null;
  /** ms epoch */
  token_expiry: number | null;
}

interface StoredSession {
  token: string | null;
  /** Hard expiry (ms epoch), or null if none stored. */
  expiry: number | null;
}

// Every request needs the token, and each read of the file is a round trip to the Tauri
// process. Set by the first read that finds a token and by every save and clear.
let session: StoredSession | null = null;
let pendingRead: Promise<StoredSession> | null = null;

/** Also detaches a read still under way: what it brings back is older than `next`. */
function setSession(next: StoredSession): void {
  session = next;
  pendingRead = null;
}

async function loadFile(): Promise<SessionFile | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<SessionFile | null>('session_load');
}

/**
 * Save a Better Auth bearer session (result of the native token-exchange).
 * The opaque `token` is stored as the access token — read back by
 * getDesktopToken() → apiClient `Authorization: Bearer`. `expiresAt` is an ISO
 * timestamp from the exchange response.
 */
export async function saveSession(
  token: string,
  user?: StoredUser,
  expiresAt?: string
): Promise<void> {
  const expiryMs = expiresAt ? Date.parse(expiresAt) : NaN;
  const hasExpiry = !Number.isNaN(expiryMs);

  setSession({ token, expiry: hasExpiry ? expiryMs : null });

  if (isDesktopApp()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const file: SessionFile = {
        access_token: token,
        user: user ?? null,
        token_expiry: hasExpiry ? expiryMs : null,
      };
      await invoke('session_save', { session: file });
    } catch (error) {
      console.error('[SecureStorage] Failed to save session:', error);
    }
    return;
  }

  localStorage.setItem('gruenerator_access_token', token);
  if (user) {
    localStorage.setItem('gruenerator_user', JSON.stringify(user));
  }
  if (hasExpiry) {
    localStorage.setItem('gruenerator_token_expiry', String(expiryMs));
  }
}

async function readSession(): Promise<StoredSession> {
  if (isDesktopApp()) {
    try {
      const file = await loadFile();
      return { token: file?.access_token || null, expiry: file?.token_expiry || null };
    } catch (error) {
      console.error('[SecureStorage] Failed to read session:', error);
      return { token: null, expiry: null };
    }
  }

  // Fallback to localStorage
  const expiry = localStorage.getItem('gruenerator_token_expiry');
  return {
    token: localStorage.getItem('gruenerator_access_token'),
    expiry: expiry ? parseInt(expiry, 10) : null,
  };
}

/**
 * Get the bearer token and its expiry, from memory once they are known.
 */
export async function getStoredSession(): Promise<StoredSession> {
  if (session) return session;

  const read = (pendingRead ??= readSession());
  const found = await read;
  // Saved or cleared while reading: only the newer state counts.
  if (session) return session;

  if (pendingRead === read) pendingRead = null;
  // "No token" is not kept: a failed read looks the same and must not last.
  if (found.token) session = found;
  return found;
}

/**
 * Get the stored user from secure storage
 */
export async function getStoredUser(): Promise<StoredUser | null> {
  if (isDesktopApp()) {
    try {
      return (await loadFile())?.user ?? null;
    } catch (error) {
      console.error('[SecureStorage] Failed to read user:', error);
      return null;
    }
  }

  // Fallback to localStorage
  const userJson = localStorage.getItem('gruenerator_user');
  if (userJson) {
    try {
      return JSON.parse(userJson) as StoredUser;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Clear all tokens from secure storage
 */
export async function clearTokens(): Promise<void> {
  setSession({ token: null, expiry: null });

  if (isDesktopApp()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('session_clear');
    } catch (error) {
      console.error('[SecureStorage] Failed to clear session:', error);
    }
    return;
  }

  // Fallback to localStorage
  localStorage.removeItem('gruenerator_access_token');
  localStorage.removeItem('gruenerator_refresh_token');
  localStorage.removeItem('gruenerator_user');
  localStorage.removeItem('gruenerator_token_expiry');
  // Also clear old key for backwards compatibility
  localStorage.removeItem('gruenerator_desktop_token');
  console.log('[SecureStorage] Tokens cleared from localStorage (fallback)');
}
