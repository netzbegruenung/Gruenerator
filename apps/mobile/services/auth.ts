import { useUserProfileStore } from '@gruenerator/chat/stores';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuthStore, setAuthStoreConfig } from '@gruenerator/shared/stores';
import { isAxiosError } from 'axios';
import { makeRedirectUri } from 'expo-auth-session';
import {
  CryptoDigestAlgorithm,
  CryptoEncoding,
  digestStringAsync,
  getRandomBytesAsync,
} from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';

import { getErrorMessage } from '../utils/errors';

import { getGlobalApiClient, API_ENDPOINTS } from './api';
import { type AuthSource } from './loginProviders';
import { clearPersistedMonitorQueries } from './monitorCache';
import { queryClient } from './queryClient';
import { secureStorage } from './storage';

import type { ProfileUpdateBody } from '@gruenerator/contracts';
import type { User } from '@gruenerator/shared';

WebBrowser.maybeCompleteAuthSession();

const PROFILE_REFRESH_MS = 24 * 60 * 60 * 1000;

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://gruenerator.eu/api';

// Derived from the provider table rather than spelled out again — see
// `loginProviders.ts` for why it is defined over there. Re-exported so the
// callers that have always imported it from here keep working.
export type { AuthSource };

export const REDIRECT_URI = makeRedirectUri({
  scheme: 'gruenerator',
  path: 'auth/callback',
});

// Response shape from Better Auth's `mobileTokenExchange` plugin endpoint at
// `/api/auth/v2/token-exchange-code`. The `token` field is an opaque Better
// Auth session token that the `bearer()` plugin teaches `getSession` to
// accept as a drop-in for the session cookie.
interface TokenExchangeCodeResponse {
  token: string;
  user: User;
  expiresAt: string;
}

export function configureAuthStore(): void {
  const apiClient = getGlobalApiClient();

  setAuthStoreConfig({
    onClearAuth: async () => {
      await secureStorage.clearAll();
      // Das Profil der abgemeldeten Person mit abräumen — sonst hielte der
      // Store ihre Rollen weiter, `isHydrated` bliebe true, und das nächste
      // Konto sähe bis zum Eintreffen seiner eigenen Antwort die
      // Landesverbands-Zuteilung des vorigen. Also genau der Fehler, gegen den
      // die Zuteilung überhaupt da ist, nur mit vertauschten Konten.
      //
      // Beide Speicher, nicht einer: der Query-Cache hält dieselbe Antwort
      // unter einem kontounabhängigen Schlüssel und würde den Store beim
      // nächsten Mount sofort wieder damit füllen.
      queryClient.clear();
      void clearPersistedMonitorQueries();
      useUserProfileStore.getState().reset();
    },

    // Both go through the contracts client rather than raw axios. Two things
    // were wrong with the hand-rolled versions: they read `response.data.user`
    // while the endpoints answer with `profile`, so the store spread `undefined`
    // and never picked up the server's canonical row; and the avatar id went out
    // as a string although the schema types it as an integer — unnoticed only
    // because raw axios skips the contract.
    updateProfileApi: async (data: Partial<User>) => {
      const res = await getContractsClient().userProfile.updateProfile({
        // `Partial<User>` is the looser shape (it carries an index signature);
        // the contract body is the authoritative one and the server validates.
        body: data as ProfileUpdateBody,
      });
      if (res.status !== 200) throw new Error('Profil konnte nicht gespeichert werden.');
      return res.body.profile as unknown as User;
    },

    updateAvatarApi: async (avatarRobotId: string) => {
      const res = await getContractsClient().userProfile.updateAvatar({
        body: { avatar_robot_id: Number(avatarRobotId) },
      });
      if (res.status !== 200) throw new Error('Avatar konnte nicht gespeichert werden.');
      return res.body.profile as unknown as User;
    },

    updateMessageColorApi: async (color: string) => {
      await apiClient.patch(API_ENDPOINTS.AUTH_PROFILE_COLOR, { color });
    },

    // Eigener Weg statt updateProfileApi: `ai_consent` ist kein Profilfeld,
    // sondern die Anweisung daran, und der Server antwortet mit dem Zeitstempel,
    // den er gesetzt hat.
    setAiConsentApi: async (granted: boolean) => {
      const res = await getContractsClient().userProfile.updateProfile({
        body: { ai_consent: granted },
      });
      if (res.status !== 200) throw new Error('Einwilligung konnte nicht gespeichert werden.');
      return res.body.profile.ai_consent_at ?? null;
    },

    updateLocaleApi: async (locale: 'de-DE' | 'de-AT') => {
      await apiClient.put(API_ENDPOINTS.AUTH_PROFILE_LOCALE, { locale });
    },
  });
}

/**
 * PKCE (S256): stores a fresh verifier and returns its challenge. The verifier
 * is persisted because the callback may arrive in a new app process.
 */
async function createLoginChallenge(): Promise<string> {
  const bytes = await getRandomBytesAsync(32);
  const verifier = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  await secureStorage.setLoginVerifier(verifier);
  const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: CryptoEncoding.BASE64,
  });
  return digest.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Start the OAuth flow. Opens a Chrome Custom Tab to the API's /auth/login
 * entry point, which routes through Better Auth → Keycloak → Better Auth
 * callback → /auth/app-callback. The callback deep-links back to us with a
 * short-lived login code JWT.
 */
export async function login(source: AuthSource): Promise<{ success: boolean; error?: string }> {
  try {
    const challenge = await createLoginChallenge();
    const authUrl = `${API_BASE_URL}${API_ENDPOINTS.AUTH_LOGIN}?source=${source}&redirectTo=${encodeURIComponent(REDIRECT_URI)}&code_challenge=${challenge}`;

    console.log('[Auth] Opening auth session:', authUrl);
    console.log('[Auth] Redirect URI:', REDIRECT_URI);

    const result = await WebBrowser.openAuthSessionAsync(authUrl, REDIRECT_URI);

    console.log('[Auth] Browser result:', result.type);

    if (result.type === 'success' && result.url) {
      const url = new URL(result.url);
      const code = url.searchParams.get('code');

      if (code) {
        console.log('[Auth] Received login code, exchanging...');
        return await handleAuthCallback(code);
      } else {
        const error = url.searchParams.get('error');
        await secureStorage.removeLoginVerifier();
        return { success: false, error: error || 'No code received' };
      }
    } else if (result.type === 'cancel') {
      await secureStorage.removeLoginVerifier();
      return { success: false, error: 'Login cancelled' };
    } else {
      // No cleanup: Android can report `dismiss` while the router is still
      // delivering the callback, and that exchange needs the verifier.
      return { success: false, error: 'Login failed' };
    }
  } catch (error: unknown) {
    console.error('[Auth] Login error:', error);
    await secureStorage.removeLoginVerifier();
    return { success: false, error: getErrorMessage(error) };
  }
}

// On Android, an OAuth callback URL is delivered to BOTH the WebBrowser
// Custom Tab (resolving openAuthSessionAsync's promise in login()) AND the
// Android Intent system (which Expo Router routes to /auth/callback.tsx).
// Without deduplication, the same one-shot JWT would be exchanged twice,
// both writers would mutate useAuthStore, and two concurrent router.replace
// calls would tear down the Fabric root. This cache ensures exactly one
// HTTP exchange per code; every subsequent caller awaits the same promise.
const inFlightExchanges = new Map<string, Promise<{ success: boolean; error?: string }>>();

/**
 * Exchange a one-shot login-code JWT for a Better Auth session token.
 *
 * Idempotent by `code`: repeated calls with the same code await the first
 * in-flight request instead of issuing a new one.
 */
export async function handleAuthCallback(
  code: string
): Promise<{ success: boolean; error?: string }> {
  const existing = inFlightExchanges.get(code);
  if (existing) {
    return existing;
  }

  const promise = exchangeCodeForTokens(code);
  inFlightExchanges.set(code, promise);
  return promise;
}

/**
 * The Better Auth session / token-exchange payload only carries auth identity
 * (id, email, name). Profile fields like `display_name`, `avatar_robot_id` and
 * `locale` live in the `profiles` table and are served by GET /auth/profile.
 * Fetch that and merge it into the stored user so UI reading `user.display_name`
 * (e.g. the start-screen greeting) shows the real name instead of the
 * "Grüner" fallback.
 */
async function hydrateProfile(): Promise<void> {
  const current = useAuthStore.getState().user;
  // The name is fetched once per login and then kept until logout; the rest of
  // the profile is re-read at most once a day. Both keep the launch free of a
  // request whose answer would almost never differ.
  const syncedAt = await secureStorage.getProfileSyncedAt();
  if (current?.display_name && syncedAt && Date.now() - syncedAt < PROFILE_REFRESH_MS) return;

  try {
    const apiClient = getGlobalApiClient();
    const response = await apiClient.get<{ success: boolean; user?: User }>(
      API_ENDPOINTS.AUTH_PROFILE
    );
    const profile = response.data?.user;
    if (profile) {
      const merged = {
        ...current,
        ...profile,
        ...(current?.display_name && { display_name: current.display_name }),
      } as User;
      await secureStorage.setProfileSyncedAt(Date.now());
      // Unchanged since the cached copy: nothing to persist, and a fresh user
      // object would re-render every `useAuth` consumer for no visible change.
      if (JSON.stringify(merged) === JSON.stringify(current)) return;
      await secureStorage.setUser(JSON.stringify(merged));
      useAuthStore.getState().setAuthState({ user: merged });
    }
  } catch (error: unknown) {
    console.warn('[Auth] Profile hydration failed:', getErrorMessage(error));
  }
}

async function exchangeCodeForTokens(code: string): Promise<{ success: boolean; error?: string }> {
  try {
    const apiClient = getGlobalApiClient();

    const codeVerifier = await secureStorage.getLoginVerifier();
    const response = await apiClient.post<TokenExchangeCodeResponse>(
      API_ENDPOINTS.AUTH_TOKEN_EXCHANGE_CODE,
      { code, ...(codeVerifier !== null && { codeVerifier }) }
    );

    if (response.data.token && response.data.user) {
      await secureStorage.setToken(response.data.token);
      await secureStorage.setUser(JSON.stringify(response.data.user));
      if (response.data.expiresAt) {
        await secureStorage.setExpiresAt(response.data.expiresAt);
      }

      useAuthStore.getState().setAuthState({
        user: response.data.user,
      });
      await hydrateProfile();

      console.log('[Auth] Login successful for:', response.data.user.email);
      return { success: true };
    }

    return { success: false, error: 'Invalid response from server' };
  } catch (error: unknown) {
    console.error('[Auth] Callback error:', error);
    return { success: false, error: getErrorMessage(error) };
  } finally {
    await secureStorage.removeLoginVerifier();
  }
}

/**
 * Restore the session on app launch. The bearer() plugin lets
 * /auth/v2/get-session accept `Authorization: Bearer <token>` the same way it
 * accepts a cookie on web.
 *
 * Persistence is optimistic and failure-aware: a stored token first restores
 * the cached user so the UI is authenticated immediately (works offline, never
 * flashes login on a slow start). The server probe then runs in the background
 * and only logs the user out on a *definitive* "session gone" signal (a 2xx
 * with no user, or a 401/403). A network/timeout/5xx is treated as "couldn't
 * verify" — the session is kept, not destroyed.
 */
export async function checkAuthStatus(): Promise<boolean> {
  const token = await secureStorage.getToken();
  if (!token) {
    useAuthStore.getState().setLoading(false);
    return false;
  }

  // If we know the session is past its hard expiry, skip the optimistic restore
  // and go straight to a clean login instead of flashing the authenticated UI.
  const expiresAt = await secureStorage.getExpiresAt();
  if (expiresAt) {
    const expiresMs = Date.parse(expiresAt);
    if (!Number.isNaN(expiresMs) && Date.now() > expiresMs) {
      await secureStorage.clearAll();
      useAuthStore.getState().clearAuth();
      return false;
    }
  }

  // Optimistic restore: show authenticated UI from the cached user immediately.
  let restoredOptimistically = false;
  const cachedUserJson = await secureStorage.getUser();
  if (cachedUserJson) {
    try {
      const cachedUser = JSON.parse(cachedUserJson) as User;
      useAuthStore.getState().setAuthState({ user: cachedUser });
      restoredOptimistically = true;
    } catch (error: unknown) {
      console.warn('[Auth] Cached user parse failed:', getErrorMessage(error));
    }
  }

  // Background verification against the server.
  try {
    const apiClient = getGlobalApiClient();
    const response = await apiClient.get<{ user?: User; session?: unknown } | null>(
      API_ENDPOINTS.AUTH_GET_SESSION
    );

    if (response.data && response.data.user) {
      // Layered over the cached user, not replacing it: the session only knows
      // the identity, so a plain swap would drop `display_name` and flash the
      // „Grüner“ greeting until `hydrateProfile` has answered.
      const cachedUser = useAuthStore.getState().user;
      useAuthStore.getState().setAuthState({ user: { ...cachedUser, ...response.data.user } });
      await hydrateProfile();
      return true;
    }

    // 2xx with no user → session is definitively gone.
    await secureStorage.clearAll();
    useAuthStore.getState().clearAuth();
    return false;
  } catch (error: unknown) {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status === 401 || status === 403) {
      // Server explicitly rejected the token → genuine logout.
      await secureStorage.clearAll();
      useAuthStore.getState().clearAuth();
      return false;
    }
    // Network / timeout / 5xx → indeterminate. Keep the optimistically restored
    // session; the user stays logged in on their cached identity.
    console.error(
      '[Auth] Could not verify session (keeping cached login):',
      getErrorMessage(error)
    );
    if (!restoredOptimistically) {
      useAuthStore.getState().setLoading(false);
    }
    return restoredOptimistically;
  }
}

export async function logout(): Promise<void> {
  try {
    useAuthStore.getState().setLoggingOut(true);

    const apiClient = getGlobalApiClient();
    await apiClient.post(API_ENDPOINTS.AUTH_MOBILE_LOGOUT).catch((err: unknown) => {
      // Server-side session invalidation is best-effort; local cleanup is
      // what actually logs the user out on the device. The previous
      // empty-arrow .catch hid every server-side logout failure (Better Auth
      // 500s, network drops, expired bearer tokens) — log to surface in the
      // React Native console + Metro logs. Server-side captures land in
      // GlitchTip via the `onAPIError` hook in `apps/api/config/betterAuth.ts`
      // (PR #974), so we don't need a client-side Sentry SDK here.
      console.error('[Auth] Logout endpoint failed (proceeding with local cleanup):', err);
    });
  } finally {
    await secureStorage.clearAll();
    useAuthStore.getState().clearAuth();
    useAuthStore.getState().setLoggingOut(false);
  }
}

/** Raised when the server refuses deletion; its message is safe to show. */
export class DeleteAccountError extends Error {}

/**
 * Deletes the account on the server, then runs the normal logout cleanup.
 * The server revokes the session, so logout()'s own POST may fail — it already
 * tolerates that. Throws (German message) when the server refuses; local state
 * stays untouched in that case.
 */
export async function deleteAccount(): Promise<void> {
  const res = await getContractsClient().userProfile.deleteAccount({
    body: { confirm: 'löschen' },
  });
  if (res.status !== 200) {
    const body: unknown = res.body;
    const message =
      typeof body === 'object' && body !== null && 'message' in body ? body.message : null;
    throw new DeleteAccountError(
      typeof message === 'string' && message
        ? message
        : 'Das Konto konnte nicht gelöscht werden. Bitte versuche es erneut.'
    );
  }
  await logout();
}
