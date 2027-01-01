import { type UserProfile } from '@gruenerator/contracts';

/**
 * User profile from backend
 */
export interface User {
  id: string;
  email: string;
  display_name?: string;
  /** Mirrors the Grüner Login; read-only in both apps. */
  username?: string;
  avatar_robot_id?: string;
  avatar_image?: UserProfile['avatar_image'];
  locale?: 'de-DE' | 'de-AT';
  /**
   * Accessibility overrides. Each one sits *on top of* the OS setting rather
   * than replacing it: unset means "follow the system", true means "reduce
   * regardless". Never read them directly — go through the platform's hook, so
   * the OS value is part of the answer.
   */
  reduce_motion?: boolean;
  reduce_transparency?: boolean;
  /**
   * Zeitpunkt der ausdrücklichen Einwilligung nach Art. 9 Abs. 2 lit. a DSGVO;
   * `null` heißt „nicht erteilt bzw. widerrufen". Fehlt die Angabe, fragen Web
   * und App vor der ersten KI-Nutzung nach.
   *
   * Trotz Index-Signatur ausgeschrieben: das Feld entscheidet, ob ein blockierendes
   * Gate erscheint, und ein Tippfehler wäre sonst still `undefined` — also
   * „nicht erteilt" — und würde alle aussperren.
   */
  ai_consent_at?: string | null;
  user_metadata?: {
    chat_color?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/**
 * Core authentication state shared across platforms
 */
export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  isLoggingOut: boolean;
  selectedMessageColor: string;
  locale: 'de-DE' | 'de-AT';
}

/**
 * Authentication actions
 */
export interface AuthActions {
  setAuthState: (data: Partial<AuthState> & { user: User }) => void;
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  setLoggingOut: (loggingOut: boolean) => void;
  clearAuth: () => void;
  updateProfile: (profileData: Partial<User>) => Promise<User>;
  updateAvatar: (avatarRobotId: string) => Promise<User>;
  updateMessageColor: (color: string) => Promise<void>;
  updateLocale: (locale: 'de-DE' | 'de-AT') => Promise<void>;
  /**
   * Ausdrückliche Einwilligung nach Art. 9 Abs. 2 lit. a DSGVO erteilen oder
   * widerrufen. Eigene Aktion statt `updateProfile({ ai_consent })`, weil
   * `ai_consent` kein Feld des Profils ist, sondern die Anweisung daran — der
   * Server setzt daraufhin `ai_consent_at`. Über `updateProfile` bräuchte jeder
   * Aufrufer einen Cast an `Partial<User>` vorbei.
   */
  setAiConsent: (granted: boolean) => Promise<void>;
}

export type AuthStore = AuthState & AuthActions;

/**
 * Configuration for API client
 */
/**
 * Context about the 401 that triggered {@link ApiConfig.onUnauthorized}.
 * All fields optional — the handler works with or without them (a bare
 * `() => …` stays assignable). Used for session-debug correlation.
 */
export interface UnauthorizedInfo {
  url?: string | undefined;
  method?: string | undefined;
  status?: number | undefined;
  requestId?: string | undefined;
  code?: string | undefined;
}

export interface ApiConfig {
  baseURL: string;
  getAuthToken?: () => Promise<string | null>;
  onUnauthorized?: (info?: UnauthorizedInfo) => void | Promise<boolean>;
  /**
   * Called when a response carries a refreshed bearer token (Better Auth's
   * `set-auth-token` header). Persist it so the stored token tracks the server
   * session and never drifts. Bearer/mobile only — omitted on web (cookie mode).
   */
  onTokenRefresh?: (token: string) => void | Promise<void>;
}

/**
 * Default auth state values
 */
export const DEFAULT_AUTH_STATE: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: true,
  error: null,
  isLoggingOut: false,
  selectedMessageColor: '#008939', // Default Klee
  locale: 'de-DE',
};
