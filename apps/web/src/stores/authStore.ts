import { clearAllDrafts, useUserProfileStore } from '@gruenerator/chat/stores';
import {
  type ChatBackground,
  type FeedbackButtonMode,
  type StartLayout,
  type StartPage,
  type SupportedLocale,
  type TtsVoiceId,
  type UserProfile,
} from '@gruenerator/contracts';
import {
  ApiError,
  getContractsClient,
  registerAiConsentRequiredHandler,
  setApiLocale,
} from '@gruenerator/shared/api';
import { detectCountry } from '@gruenerator/shared/auth/loginProviders';
import { getPinnedLocale } from '@gruenerator/shared/instances';
import { toast } from '@gruenerator/ui';
import { create } from 'zustand';

import apiClient, { setLoggingOutFlag } from '../components/utils/apiClient';
import { CURRENT_INSTANCE } from '../config/instance';
import { getCachedAuthEntry } from '../features/auth/instantAuthCache';
import { INSTANT_AUTH_CACHE, LOGIN_INTENT, LOGOUT_TIMESTAMP } from '../features/auth/storageKeys';
import { clearCreatorSession } from '../features/image-studio/freitext/creatorSessionStorage';
import { clearBrowserRecordings } from '../features/meetings/recorder/browserRecorder';
import { useLastTranscriptionStore } from '../features/transkription/stores/lastTranscriptionStore';
import { authClient } from '../lib/authClient';
import { sessionDebug } from '../lib/sessionDebug';
import { clearDesktopSession, openDesktopLogin, type AuthSource } from '../utils/desktopAuth';
import { isDesktopApp } from '../utils/platform';

// =============================================================================
// Type Definitions
// =============================================================================

// Derived from the contract's localeSchema — re-exported here because most
// consumers already import it from this store.
export type { SupportedLocale };

// User is the canonical UserProfile from @gruenerator/contracts — same Zod
// schema the backend validates at the Better Auth boundary.
export type User = UserProfile;

export interface AuthStateData {
  user: User | null;
  isAuthenticated: boolean;
  /** `false` for a session restored from disk that the server has not confirmed yet. */
  serverConfirmed?: boolean;
}

export interface ProfileData {
  display_name?: string;
  email?: string;
  [key: string]: unknown;
}

export interface DeleteAccountConfirmation {
  confirm?: string;
  password?: string;
  confirmation?: string;
}

export interface AuthStore {
  // State
  user: User | null;
  isAuthenticated: boolean;
  // True only when /auth/status (or login flow) has confirmed authentication
  // in the CURRENT page load. Deliberately NOT persisted: every reload starts
  // false and must be re-confirmed by the server before downstream code
  // trusts the cached optimistic state. Prevents the cache-driven redirect
  // loop where stale `isAuthenticated: true` survives a backend session expiry.
  hasServerConfirmed: boolean;
  isLoading: boolean;
  error: string | null;
  isLoggingOut: boolean;
  selectedMessageColor: string;
  locale: SupportedLocale;
  // Actions
  setAuthState: (data: AuthStateData) => void;
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  setLoggingOut: (loggingOut: boolean) => void;
  clearAuth: (source?: string) => void;
  updateProfile: (profileData: ProfileData) => Promise<ProfileData>;
  updateAvatar: (avatarRobotId: string) => Promise<ProfileData>;
  updateMessageColor: (color: string) => Promise<string>;
  login: (source?: AuthSource) => void;
  setLoginIntent: () => void;
  logout: () => Promise<void>;
  register: () => void;
  deleteAccount: (
    confirmationData?: DeleteAccountConfirmation
  ) => Promise<{ success: boolean; message: string }>;
  sendPasswordResetEmail: (email: string) => Promise<{ success: boolean; message: string }>;
  updatePassword: () => void;
  canManageAccount: () => boolean;
  signup: () => void;
  updateLocale: (newLocale: SupportedLocale) => Promise<boolean>;
  updateChatBackground: (background: ChatBackground) => Promise<boolean>;
  updateStartPage: (page: StartPage) => Promise<boolean>;
  updateStartLayout: (layout: StartLayout) => Promise<boolean>;
  updateTtsVoice: (voiceId: TtsVoiceId | null) => Promise<boolean>;
  updateFeedbackButton: (mode: FeedbackButtonMode) => Promise<boolean>;
  updateA11yPreference: (
    field: 'reduce_motion' | 'reduce_transparency' | 'show_skip_link' | 'show_page_elements',
    enabled: boolean
  ) => Promise<boolean>;
  /**
   * Ausdrückliche Einwilligung nach Art. 9 Abs. 2 lit. a DSGVO in die
   * Verarbeitung besonderer Kategorien (die Eingaben können politische
   * Meinungen enthalten). `true` erteilt, `false` widerruft.
   *
   * Nicht optimistisch: eine erteilte Einwilligung, die der Server nie
   * angenommen hat, wäre eine falsche Behauptung genau an der Stelle, an der
   * es auf den Nachweis ankommt.
   */
  setAiConsent: (granted: boolean) => Promise<boolean>;
  /** Sharepics zur Qualitätskontrolle; `false` deletes every stored copy on the server. */
  setSharepicQualityConsent: (granted: boolean) => Promise<boolean>;
  /** Mit der Friends-Community teilen; `false` deletes everything shared on the server. */
  setFriendsShareConsent: (granted: boolean) => Promise<boolean>;
}

// Detect browser locale for unauthenticated default. Zeitzone vor Sprache, wie
// auf der Login-Seite: österreichische Geräte melden fast nie `de-AT`.
function detectBrowserLocale(): SupportedLocale {
  return detectCountry() === 'at' ? 'de-AT' : 'de-DE';
}

/**
 * The locale this app actually runs in: the instance's pin if it has one,
 * otherwise the user's stored preference, otherwise the browser guess.
 *
 * The pin outranks the stored value on purpose. An instance that pins its
 * locale does not deploy the other country's notebooks, agents and recipes, so
 * honouring a `de-AT` profile there would not translate the app — it would
 * empty it, and the settings switch that produced the value is gone too, which
 * would leave no way back. `GeneralTab` hides the switch from the same source.
 */
function effectiveLocale(stored?: string | null): SupportedLocale {
  return getPinnedLocale(CURRENT_INSTANCE) ?? (stored as SupportedLocale) ?? detectBrowserLocale();
}

// Storage key aliases. The literals live in `features/auth/storageKeys.ts` so every
// read/write site shares the same string — see that file for the rationale.
const LOGOUT_TIMESTAMP_KEY = LOGOUT_TIMESTAMP;
const LOGIN_INTENT_KEY = LOGIN_INTENT;

// Helper functions for legacy compatibility (deprecated)
const legacyHelpers = {
  /**
   * Legacy compatibility - beta features are now managed via backend API
   * @deprecated Use authStore.updateBetaFeature directly
   */
  async updateUserBetaFeatures(featureKey: string, isEnabled: boolean): Promise<unknown> {
    // Delegate to new implementation
    const store = useAuthStore.getState();
    return (
      store as unknown as {
        updateBetaFeature?: (key: string, enabled: boolean) => Promise<unknown>;
      }
    ).updateBetaFeature?.(featureKey, isEnabled);
  },

  /**
   * Legacy compatibility - message color is now managed via backend API
   * @deprecated Use authStore.updateMessageColor directly
   */
  async updateUserMessageColor(newColor: string): Promise<string> {
    // Delegate to new implementation
    const store = useAuthStore.getState();
    return store.updateMessageColor(newColor);
  },
};

// Warm start: mirror the same instant-auth cache that seeds React Query's
// `initialData`, so the store does not report "no user" while RequireAuth
// already renders the page from that cache. Without this every
// `withAuthRequired` page showed LoginRequired and held its own requests
// back for a full /auth/status round-trip. The seed is optimistic only —
// `hasServerConfirmed` stays false until `applyAuthAnswer` confirms it.
const seededUser: User | null = (() => {
  const cached = getCachedAuthEntry()?.data;
  return cached?.isAuthenticated && cached.user ? cached.user : null;
})();
if (seededUser) setApiLocale(effectiveLocale(seededUser.locale));

/**
 * Zustand store for authentication state management
 */
export const useAuthStore = create<AuthStore>((set, get) => ({
  // Auth state — Zustand no longer persists to localStorage. React Query's
  // instant-auth cache (seeded via `initialData` in useAuth) is the single
  // source of truth for a warm start; this store is an in-memory mirror,
  // seeded from that cache above and populated by the queryFn's
  // `applyAuthAnswer` → `setAuthState`.
  user: seededUser,
  isAuthenticated: !!seededUser,
  // Intentionally always false on init — server must reconfirm every load.
  hasServerConfirmed: false,
  isLoading: true,
  error: null,
  isLoggingOut: false, // New state to track logout in progress

  selectedMessageColor: seededUser?.chat_color || '#008939', // Default Klee

  // Locale/language preference
  locale: effectiveLocale(seededUser?.locale),

  // Main actions
  setAuthState: (data: AuthStateData) => {
    const userLocale: SupportedLocale = effectiveLocale(data.user?.locale);
    // Let every API client advertise the profile locale from here on. Until
    // this point the header carries the browser guess, which is wrong for an
    // AT user on a German-language browser.
    setApiLocale(userLocale);

    set({
      user: data.user,
      isAuthenticated: data.isAuthenticated,
      // Unless the caller says otherwise, setAuthState carries a server-confirmed
      // truth (either from /auth/status or the login flow). Promotes the cached optimistic
      // state to the "verified" tier that downstream consumers trust for
      // sensitive decisions.
      hasServerConfirmed: data.isAuthenticated && data.serverConfirmed !== false,
      isLoading: false,
      error: null,
      // Extract color from canonical UserProfile field. The legacy
      // `user_metadata.chat_color` path never matched the real shape — it
      // was reading undefined and falling through to the default. Now we
      // read the actual `chat_color` field typed on the contract.
      selectedMessageColor: data.user?.chat_color || '#008939',
      locale: userLocale,
    });
  },

  setLoading: (isLoading: boolean) => set({ isLoading }),

  setError: (error: string | null) => {
    set({ error, isLoading: false });
  },

  setLoggingOut: (loggingOut: boolean) => set({ isLoggingOut: loggingOut }),

  clearAuth: (source = 'unknown') => {
    sessionDebug('teardown.clearAuth', { source });
    // CRITICAL: Set logout timestamp to prevent immediate re-auth
    localStorage.setItem(LOGOUT_TIMESTAMP_KEY, Date.now().toString());

    // Clear the instant-auth cache used by useInstantAuth() / getCachedAuthState()
    // Without this, LoginPage reads stale cached auth and causes redirect loops.
    localStorage.removeItem(INSTANT_AUTH_CACHE);

    // The sharepic creator keeps its chat in localStorage; it must not outlive the account.
    clearCreatorSession();
    // Ungesendete Chat-Entwürfe ebenso (geteilte Rechner), aber nur, wenn die
    // Person geht: läuft bloß die Sitzung ab ('authq-guest'), braucht sie ihren
    // halben Text nach dem erneuten Anmelden. Fremde Konten sehen ihn nicht,
    // denn ein Entwurf hängt am Chat, den nur sein Konto öffnen kann.
    if (
      source === 'logout' ||
      source === 'logout-emergency' ||
      source.startsWith('delete-account')
    ) {
      clearAllDrafts();
      useLastTranscriptionStore.getState().clear();
      // Only the copies in this browser; the Mac app keeps its own recordings.
      void clearBrowserRecordings().catch(console.error);
      // Not for 'authq-guest': that answer may predate a login that has just
      // stored a new token.
      void clearDesktopSession();
    }

    // Clear React Query cache to prevent stale auth data
    if (
      typeof window !== 'undefined' &&
      (
        window as Window & {
          queryClient?: {
            removeQueries: (options: { queryKey: string[] }) => void;
            clear: () => void;
          };
        }
      ).queryClient
    ) {
      const win = window as Window & {
        queryClient: {
          removeQueries: (options: { queryKey: string[] }) => void;
          clear: () => void;
        };
      };
      win.queryClient.removeQueries({ queryKey: ['authStatus'] });
      win.queryClient.clear();
    }

    // user-defaults RQ cache is cleared via win.queryClient.clear() above
    useUserProfileStore.getState().reset();

    // No profile any more — fall back to the browser guess, in the store and on
    // the wire alike, so the next (anonymous) request stops claiming the old
    // user's locale.
    const browserLocaleOnLogout = effectiveLocale();
    setApiLocale(browserLocaleOnLogout);

    // Reset store to default state
    set({
      user: null,
      isAuthenticated: false,
      hasServerConfirmed: false,
      isLoading: false,
      error: null,
      isLoggingOut: false,
      selectedMessageColor: '#008939',
      locale: browserLocaleOnLogout,
    });
  },

  // Profile management via typed contracts client
  updateProfile: async (profileData: ProfileData): Promise<ProfileData> => {
    // ProfileData is loosely typed (index signature); pick the fields the
    // contract body declares, guarding the `unknown`-typed values.
    const body: {
      display_name?: string;
      username?: string;
      email?: string;
      custom_prompt?: string;
    } = {};
    if (typeof profileData.display_name === 'string') body.display_name = profileData.display_name;
    if (typeof profileData.username === 'string') body.username = profileData.username;
    if (typeof profileData.email === 'string') body.email = profileData.email;
    if (typeof profileData.custom_prompt === 'string')
      body.custom_prompt = profileData.custom_prompt;

    const res = await getContractsClient().userProfile.updateProfile({ body });
    if (res.status !== 200) {
      throw new ApiError(res.status, `Profil-Update fehlgeschlagen (HTTP ${res.status})`);
    }

    // Update user in store with new profile data
    set((state) => ({
      user: state.user ? { ...state.user, ...res.body.profile } : null,
    }));

    return res.body.profile;
  },

  // Avatar update via typed contracts client
  updateAvatar: async (avatarRobotId: string): Promise<ProfileData> => {
    const res = await getContractsClient().userProfile.updateAvatar({
      body: { avatar_robot_id: Number(avatarRobotId) },
    });
    if (res.status !== 200) {
      throw new ApiError(res.status, `Avatar-Update fehlgeschlagen (HTTP ${res.status})`);
    }

    // Update user in store with new avatar
    set((state) => ({
      user: state.user ? { ...state.user, ...res.body.profile } : null,
    }));

    return res.body.profile;
  },

  // Message color management via typed contracts client
  updateMessageColor: async (color: string): Promise<string> => {
    // Optimistic update
    set({ selectedMessageColor: color });

    try {
      const res = await getContractsClient().userProfile.updateMessageColor({ body: { color } });
      if (res.status !== 200) {
        throw new ApiError(res.status, `Message Color Update fehlgeschlagen (HTTP ${res.status})`);
      }

      return res.body.messageColor;
    } catch (error: unknown) {
      // Revert optimistic update on failure
      const state = get();
      const previousColor = state.user?.chat_color || '#008939';
      set({ selectedMessageColor: previousColor });
      throw error;
    }
  },

  // Auth actions
  login: (source?: AuthSource) => {
    if (isDesktopApp()) {
      // Surface failures instead of swallowing them: a rejected open() (e.g.
      // browser couldn't launch) would otherwise leave the button looking dead.
      openDesktopLogin(source || 'gruenerator-login').catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unbekannter Fehler';
        console.error('[AuthStore] Desktop login failed:', error);
        toast.error(`Anmeldung konnte nicht gestartet werden: ${message}`);
      });
    } else {
      // Navigate to SPA login page which shows provider buttons
      window.location.href = source ? `/login?source=${source}` : '/login';
    }
  },

  // Set login intent for conscious login attempts
  setLoginIntent: () => {
    setLoginIntent();
  },

  logout: async () => {
    const state = get();

    // Prevent multiple concurrent logout attempts
    if (state.isLoggingOut) {
      return;
    }

    try {
      sessionDebug('logout.begin', {});
      // Step 1: Set logging out state immediately for smooth UX
      set({ isLoggingOut: true });
      setLoggingOutFlag(true);

      if (isDesktopApp()) {
        const { discardMeetingsBeforeSignOut } = await import('../features/desktop/meetingSignOut');
        if (!(await discardMeetingsBeforeSignOut())) return;
      }

      // Step 2: Call backend logout API FIRST (before clearing local state)
      let backendResponse: Record<string, unknown> | null = null;
      try {
        const response = await apiClient.post('/auth/logout');

        backendResponse = response.data as Record<string, unknown> | null;
        console.log('[AuthStore] Backend logout response:', backendResponse);

        // Check if backend logout actually succeeded
        if (backendResponse && !backendResponse.success) {
          console.error('[AuthStore] Backend logout failed:', backendResponse);

          // If backend reports specific session destruction failure, handle it
          if (backendResponse.error === 'session_destruction_failed') {
            console.warn('[AuthStore] Session destruction failed, will need manual recovery');
            // Continue with local cleanup but flag for potential issues
          } else {
            throw new Error(`Backend logout failed: ${backendResponse.message || 'Unknown error'}`);
          }
        }
      } catch (error: unknown) {
        console.error('[AuthStore] Backend logout API error:', error);

        // For network errors, still try to clean up locally but log the issue
        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
        backendResponse = {
          success: false,
          error: 'network_error',
          message: errorMessage,
          sessionCleared: false,
        };
      }

      // Step 4: Clear local state after backend confirmation (or on backend failure)
      console.log('[AuthStore] Clearing local authentication state...');
      get().clearAuth('logout');

      // Step 5: Handle SSO logout if backend provided logout URL
      const ssoLogoutUrlValue =
        backendResponse?.keycloakBackgroundLogoutUrl ||
        backendResponse?.authentikBackgroundLogoutUrl;
      const ssoLogoutUrl = typeof ssoLogoutUrlValue === 'string' ? ssoLogoutUrlValue : null;
      if (ssoLogoutUrl) {
        console.log('[AuthStore] Performing background SSO logout...');

        // Method 1: Try fetch with no-cors (fire-and-forget)
        try {
          fetch(ssoLogoutUrl, {
            mode: 'no-cors',
            credentials: 'include',
          }).catch((error) => {
            console.warn(
              '[AuthStore] Background SSO logout fetch warning (expected for no-cors):',
              error
            );
          });
        } catch (error) {
          console.warn('[AuthStore] Background SSO logout fetch error:', error);
        }

        // Method 2: Fallback with hidden iframe for better compatibility
        try {
          const iframe = document.createElement('iframe');
          iframe.style.display = 'none';
          iframe.style.width = '0';
          iframe.style.height = '0';
          iframe.src = ssoLogoutUrl;
          document.body.appendChild(iframe);

          // Clean up iframe after SSO logout
          setTimeout(() => {
            if (iframe.parentNode) {
              iframe.parentNode.removeChild(iframe);
            }
          }, 3000);
        } catch (error) {
          console.warn('[AuthStore] Background SSO iframe logout error:', error);
        }
      }

      // Step 6: Verify logout completion (optional verification)
      let verifyStillAuthenticated: boolean | undefined;
      try {
        console.log('[AuthStore] Verifying logout completion...');
        const { data: session } = await authClient.getSession({
          query: { disableCookieCache: true },
        });

        verifyStillAuthenticated = !!session?.user;
        if (session?.user) {
          console.warn(
            '[AuthStore] Warning: Still appears authenticated after logout. This may indicate a partial logout.'
          );
          // Note: Don't fail here as this could be due to SSO logout timing
        } else {
          console.log(
            '[AuthStore] Logout verification successful - user is no longer authenticated'
          );
        }
      } catch (error: unknown) {
        console.warn('[AuthStore] Logout verification failed (non-critical):', error);
      }

      sessionDebug('logout.done', {
        backendSuccess: backendResponse?.success !== false,
        ssoLogoutUrl: !!ssoLogoutUrlValue,
        verifyStillAuthenticated,
      });

      // Step 7: Navigate to home page after successful logout
      console.log('[AuthStore] Logout process completed, redirecting to home page');
      window.location.href = '/';
    } catch (error) {
      console.error('[AuthStore] Critical logout error:', error);
      sessionDebug('logout.done', { backendSuccess: false, error: true });

      // Emergency cleanup: Clear local state even if everything else failed
      try {
        get().clearAuth('logout-emergency');
      } catch (cleanupError) {
        console.error('[AuthStore] Emergency cleanup also failed:', cleanupError);
      }

      // Always redirect to home page, even on complete failure
      setTimeout(() => {
        window.location.href = '/';
      }, 100);
    } finally {
      // Always reset the logging out state
      set({ isLoggingOut: false });
      setLoggingOutFlag(false);
    }
  },

  // Registration functionality (now handled by Authentik flows)
  register: () => {
    // Deprecated: Registration is now handled through Authentik enrollment flows
  },

  // Account deletion for gruenerator users
  deleteAccount: async (
    confirmationData?: DeleteAccountConfirmation
  ): Promise<{ success: boolean; message: string }> => {
    try {
      // Primary attempt: JSON body via typed contracts client
      const res = await getContractsClient().userProfile.deleteAccount({
        body: confirmationData || {},
      });

      if (res.status !== 200) {
        throw new ApiError(res.status, `Konto-Löschung fehlgeschlagen (HTTP ${res.status})`);
      }

      // Clear local auth state
      get().clearAuth('delete-account');

      return {
        success: true,
        message: res.body.message || 'Konto erfolgreich gelöscht',
      };
    } catch (error: unknown) {
      // Try fallback with query param if the first attempt failed
      if (
        confirmationData &&
        (confirmationData.confirm || confirmationData.password || confirmationData.confirmation)
      ) {
        try {
          const confirmVal = encodeURIComponent(
            confirmationData.confirm ||
              confirmationData.password ||
              confirmationData.confirmation ||
              ''
          );
          const fallbackResponse = await apiClient.delete(
            `/auth/delete-account?confirm=${confirmVal}`,
            {
              headers: { Accept: 'application/json' },
            }
          );

          const fallbackData = fallbackResponse.data as { message?: string } | undefined;

          // Clear local auth state
          get().clearAuth('delete-account-fallback');

          return {
            success: true,
            message: fallbackData?.message || 'Konto erfolgreich gelöscht',
          };
        } catch (fallbackError: unknown) {
          const errorMessage =
            fallbackError instanceof Error
              ? fallbackError.message
              : fallbackError && typeof fallbackError === 'object' && 'response' in fallbackError
                ? (fallbackError.response as { data?: { message?: string } })?.data?.message
                : 'Kontolöschung fehlgeschlagen';
          throw {
            success: false,
            message: errorMessage || 'Kontolöschung fehlgeschlagen',
          };
        }
      }

      const errorMessage =
        error instanceof Error
          ? error.message
          : error && typeof error === 'object' && 'response' in error
            ? (error.response as { data?: { message?: string } })?.data?.message
            : 'Kontolöschung fehlgeschlagen';
      throw {
        success: false,
        message: errorMessage || 'Kontolöschung fehlgeschlagen',
      };
    }
  },

  // Password reset request for gruenerator users
  sendPasswordResetEmail: async (email: string): Promise<{ success: boolean; message: string }> => {
    try {
      const response = await apiClient.post('/auth/reset-password', { email });
      const data = response.data as { message?: string };

      return {
        success: true,
        message: data.message || 'Passwort-Reset erfolgreich',
      };
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : error && typeof error === 'object' && 'response' in error
            ? (error.response as { data?: { message?: string } })?.data?.message
            : 'Passwort-Reset fehlgeschlagen';
      throw {
        success: false,
        message: errorMessage || 'Passwort-Reset fehlgeschlagen',
      };
    }
  },

  // Legacy compatibility method (still needed for external SSO users)
  updatePassword: () => {
    // Not supported with Authentik SSO
  },

  // Helper method to check if current user can manage account (smart SSO detection)
  canManageAccount: () => {
    const currentUser = get().user;
    if (!currentUser) return false;

    const authEmail = currentUser.auth_email; // from auth.users
    const hasKeycloakId = !!currentUser.keycloak_id;

    // SSO user with email from IdP = can't change email (managed externally)
    if (hasKeycloakId && authEmail) return false;

    // SSO user without email OR local user = can manage email
    return true;
  },

  // Legacy compatibility (marked as removed)
  signup: () => {
    // Deprecated method
  },

  // Locale management (for backend communication - AI prompts, subtitler, etc.)
  updateLocale: async (newLocale: SupportedLocale): Promise<boolean> => {
    // Validate locale
    if (!['de-DE', 'de-AT'].includes(newLocale)) {
      console.warn('[AuthStore] Invalid locale:', newLocale);
      return false;
    }

    try {
      // Persist via the typed contracts client. When not authenticated the
      // locale is a local-only preference (store update below, no request).
      const state = get();
      if (state.isAuthenticated) {
        const result = await getContractsClient().userProfile.updateLocale({
          body: { locale: newLocale },
        });
        if (result.status !== 200) {
          const body: unknown = result.body;
          const message =
            body &&
            typeof body === 'object' &&
            'message' in body &&
            typeof body.message === 'string'
              ? body.message
              : 'Sprache konnte nicht gespeichert werden.';
          console.error('[AuthStore] Error updating locale:', result.status, message);
          toast.error(message);
          return false;
        }
      }

      // Update store. `user.locale` muss mitziehen: es ist der rohe Profilwert,
      // an dem das LocaleGate erkennt, ob das Land bekannt ist — bliebe er leer,
      // stünde der Dialog nach der Wahl sofort wieder da.
      setApiLocale(newLocale);
      set((state) => ({
        locale: newLocale,
        ...(state.user && { user: { ...state.user, locale: newLocale } }),
      }));

      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating locale:', errorMessage);
      toast.error('Sprache konnte nicht gespeichert werden.');
      return false;
    }
  },

  // Chat-start background preset. Applied optimistically so the workplace hero
  // re-tints on the same frame as the click, then reverted if the write fails.
  updateChatBackground: async (background: ChatBackground): Promise<boolean> => {
    const previous = get().user?.chat_background ?? 'sunrise';
    set((state) => ({
      user: state.user ? { ...state.user, chat_background: background } : null,
    }));

    try {
      const result = await getContractsClient().userProfile.updateChatBackground({
        body: { background },
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `HTTP ${result.status}`);
      }
      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating chat background:', errorMessage);
      // An unset field resolves to `sunrise` everywhere, so reverting to it is
      // the same pixels as reverting to "absent".
      set((state) => ({
        user: state.user ? { ...state.user, chat_background: previous } : null,
      }));
      toast.error('Hintergrund konnte nicht gespeichert werden.');
      return false;
    }
  },

  // Default start page — which Workplace surface the sidebar start icon and
  // the root/login redirect open. Persisted via the profile update contract.
  updateStartPage: async (page: StartPage): Promise<boolean> => {
    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { default_startpage: page },
      });
      if (result.status !== 200) {
        console.error('[AuthStore] Error updating start page:', result.status);
        toast.error('Startseite konnte nicht gespeichert werden.');
        return false;
      }

      set((state) => ({
        user: state.user ? { ...state.user, ...result.body.profile } : null,
      }));

      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating start page:', errorMessage);
      toast.error('Startseite konnte nicht gespeichert werden.');
      return false;
    }
  },

  // How `/start` is laid out: Chat and Arbeiten as tabs, or one combined page.
  updateStartLayout: async (layout: StartLayout): Promise<boolean> => {
    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { start_layout: layout },
      });
      if (result.status !== 200) {
        console.error('[AuthStore] Error updating start layout:', result.status);
        toast.error('Aufbau der Startseite konnte nicht gespeichert werden.');
        return false;
      }

      set((state) => ({
        user: state.user ? { ...state.user, ...result.body.profile } : null,
      }));

      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating start layout:', errorMessage);
      toast.error('Aufbau der Startseite konnte nicht gespeichert werden.');
      return false;
    }
  },

  // Voice for speech output. `null` clears the choice; the server then uses
  // DEFAULT_TTS_VOICE_ID. Persisted via the profile update contract like the
  // start page, so the session caches learn about it on the same path.
  updateTtsVoice: async (voiceId: TtsVoiceId | null): Promise<boolean> => {
    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { tts_voice_id: voiceId },
      });
      if (result.status !== 200) {
        console.error('[AuthStore] Error updating voice:', result.status);
        toast.error('Stimme konnte nicht gespeichert werden.');
        return false;
      }

      set((state) => ({
        // The profile omits the field when cleared; drop the stale value so the
        // settings row falls back to "Standard" instead of showing the old one.
        user: state.user
          ? { ...state.user, tts_voice_id: undefined, ...result.body.profile }
          : null,
      }));

      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating voice:', errorMessage);
      toast.error('Stimme konnte nicht gespeichert werden.');
      return false;
    }
  },

  // Darstellung des schwebenden Feedback-Buttons (Text/Icon/aus). Persisted
  // via the profile update contract.
  updateFeedbackButton: async (mode: FeedbackButtonMode): Promise<boolean> => {
    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { feedback_button: mode },
      });
      if (result.status !== 200) {
        console.error('[AuthStore] Error updating feedback visibility:', result.status);
        toast.error('Einstellung konnte nicht gespeichert werden.');
        return false;
      }

      set((state) => ({
        user: state.user ? { ...state.user, ...result.body.profile } : null,
      }));

      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating feedback visibility:', errorMessage);
      toast.error('Einstellung konnte nicht gespeichert werden.');
      return false;
    }
  },

  // Visual-accessibility preferences (Animationen/Transparenz reduzieren).
  // Optimistic so App.tsx flips the <html> data attribute on the same frame.
  updateA11yPreference: async (
    field: 'reduce_motion' | 'reduce_transparency' | 'show_skip_link' | 'show_page_elements',
    enabled: boolean
  ): Promise<boolean> => {
    const previous = get().user?.[field] ?? false;
    set((state) => ({
      user: state.user ? { ...state.user, [field]: enabled } : null,
    }));

    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { [field]: enabled },
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `HTTP ${result.status}`);
      }
      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating a11y preference:', errorMessage);
      set((state) => ({
        user: state.user ? { ...state.user, [field]: previous } : null,
      }));
      toast.error('Einstellung konnte nicht gespeichert werden.');
      return false;
    }
  },

  setAiConsent: async (granted: boolean): Promise<boolean> => {
    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { ai_consent: granted },
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `HTTP ${result.status}`);
      }
      const ai_consent_at = result.body.profile?.ai_consent_at ?? null;
      set((state) => ({
        user: state.user ? { ...state.user, ai_consent_at } : null,
      }));
      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating AI consent:', errorMessage);
      toast.error('Einwilligung konnte nicht gespeichert werden.');
      return false;
    }
  },

  setSharepicQualityConsent: async (granted: boolean): Promise<boolean> => {
    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { sharepic_quality_consent: granted },
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `HTTP ${result.status}`);
      }
      const profile = result.body.profile;
      set((state) => ({
        user: state.user
          ? {
              ...state.user,
              sharepic_quality_consent: profile?.sharepic_quality_consent ?? granted,
              sharepic_quality_consent_at: profile?.sharepic_quality_consent_at ?? null,
            }
          : null,
      }));
      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating sharepic quality consent:', errorMessage);
      toast.error('Die Einstellung konnte nicht gespeichert werden.');
      return false;
    }
  },

  setFriendsShareConsent: async (granted: boolean): Promise<boolean> => {
    try {
      const result = await getContractsClient().userProfile.updateProfile({
        body: { friends_share_consent: granted },
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `HTTP ${result.status}`);
      }
      const profile = result.body.profile;
      set((state) => ({
        user: state.user
          ? {
              ...state.user,
              friends_share_consent: profile?.friends_share_consent ?? granted,
              friends_share_consent_at: profile?.friends_share_consent_at ?? null,
              // „Ja“ löst die ältere Einwilligung ab (ProfileService).
              sharepic_quality_consent:
                profile?.sharepic_quality_consent ?? state.user.sharepic_quality_consent ?? null,
            }
          : null,
      }));
      return true;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[AuthStore] Error updating friends share consent:', errorMessage);
      toast.error('Die Einstellung konnte nicht gespeichert werden.');
      return false;
    }
  },
}));

// Der Server hat einen KI-Eingang mit „Einwilligung fehlt" abgewiesen. Damit
// ist der Zeitstempel im Store nachweislich veraltet — auf `null` gezogen
// erscheint AiConsentGate von selbst, statt dass die Nutzer*in vor einem Fehler
// steht, den sie im Dialog längst ausräumen könnte. Web hält einen eigenen
// Auth-Store, muss sich also eigens eintragen (Mobile erbt die Registrierung
// aus dem geteilten Store).
registerAiConsentRequiredHandler(() => {
  const { user } = useAuthStore.getState();
  if (user && user.ai_consent_at != null) {
    useAuthStore.setState({ user: { ...user, ai_consent_at: null } });
  }
});

// Export legacy helpers for backward compatibility
export { legacyHelpers };

// Helper to set login intent (clears logout timestamp)
const setLoginIntent = () => {
  try {
    localStorage.setItem(LOGIN_INTENT_KEY, Date.now().toString());
    localStorage.removeItem(LOGOUT_TIMESTAMP_KEY); // Clear logout timestamp for intentional login
    console.log('[AuthStore] Login intent set, cleared logout timestamp');
  } catch {
    // Ignore localStorage errors
  }
};
