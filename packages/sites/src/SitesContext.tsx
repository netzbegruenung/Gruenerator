import { type CollaborationConfig } from '@gruenerator/collab';
import { type SupportedLocale } from '@gruenerator/contracts';
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from 'react';

/**
 * Minimal user shape Sites consumes. Satisfied by each host's own user object
 * (web `UserProfile`, mobile shared `User`) — Sites only ever reads `email`,
 * `display_name` and `locale`, so it intentionally does not depend on either heavy type
 * (which disagree on whether `email` is required).
 */
export interface SitesUser {
  id: string;
  email?: string;
  display_name?: string;
  locale: SupportedLocale;
}

export interface SitesAuth {
  user: SitesUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}

/** What the KI-Seitenleiste is about: the open Website, and what is selected in it. */
export interface SitesAssistantTarget {
  siteId: string;
  /** Viewers get no chat; publishing through it is for admins (the server checks again). */
  role: 'admin' | 'editor';
  /** Read on every send: the page shown and the block/card selected, by id. */
  getSelection: () => { pageId: string | null; blockId: string | null; itemId: string | null };
}

/**
 * The chat of the KI-Seitenleiste, handed in by the host (`packages/sites` has no chat of its
 * own). `Provider` wraps the whole editor, so a running answer survives closing the tab;
 * `Panel` is the thread inside the „Chat“ tab.
 */
export interface SitesAssistantPanelProps {
  /** A message to send as soon as the thread is ready (handed over by the creator). */
  initialMessage: string | null;
  /** Called once the message is on its way, so it is not sent twice. */
  onInitialMessageSent: () => void;
}

export interface SitesAssistant {
  Provider: ComponentType<SitesAssistantTarget & { children: ReactNode }>;
  Panel: ComponentType<SitesAssistantPanelProps>;
}

export interface SitesContextValue {
  basePath: string;
  auth: SitesAuth;
  login: (redirectTo?: string) => void;
  logout: () => void | Promise<void>;
  reportError: (error: unknown, context?: Record<string, unknown>) => void;
  collaboration: CollaborationConfig;
  /** The KI-Seitenleiste; without it the editor has no „Chat“ tab. */
  assistant?: SitesAssistant | null;
}

const SitesContext = createContext<SitesContextValue | null>(null);

export interface SitesProviderProps extends SitesContextValue {
  children: ReactNode;
}

export function SitesProvider({
  basePath,
  auth,
  login,
  logout,
  reportError,
  collaboration,
  assistant = null,
  children,
}: SitesProviderProps) {
  const value = useMemo<SitesContextValue>(
    () => ({ basePath, auth, login, logout, reportError, collaboration, assistant }),
    [basePath, auth, login, logout, reportError, collaboration, assistant]
  );

  return <SitesContext.Provider value={value}>{children}</SitesContext.Provider>;
}

function useSitesContext(): SitesContextValue {
  const ctx = useContext(SitesContext);
  if (!ctx) {
    throw new Error('useSitesContext must be used inside <SitesProvider>');
  }
  return ctx;
}

export function useSitesAssistant(): SitesAssistant | null {
  return useSitesContext().assistant ?? null;
}

export function useSitesBasePath(): string {
  return useSitesContext().basePath;
}

/** The overview path (`/sites`), the create path, or one site's editor (`/sites/<handle>`). */
export function useSitesPaths() {
  const basePath = useSitesBasePath();
  return useMemo(
    () => ({
      overview: basePath,
      create: `${basePath}/erstellen`,
      site: (handle: string) => `${basePath}/${encodeURIComponent(handle)}`,
      blog: (handle: string) => `${basePath}/${encodeURIComponent(handle)}/blog`,
      article: (handle: string, postId: string) =>
        `${basePath}/${encodeURIComponent(handle)}/blog/${encodeURIComponent(postId)}`,
    }),
    [basePath]
  );
}

/** Router state the overview sets, so the way back is a step back instead of a new entry. */
export const FROM_OVERVIEW_STATE = { fromOverview: true } as const;

export function useSitesCollaboration(): CollaborationConfig {
  return useSitesContext().collaboration;
}

export function useSitesActions(): Pick<SitesContextValue, 'login' | 'logout' | 'reportError'> {
  const { login, logout, reportError } = useSitesContext();
  return { login, logout, reportError };
}

/**
 * Combined auth + actions hook. Auth state is injected by the host app via
 * `<SitesProvider auth=...>` — the web host sources it from its React-Query
 * `authStatus` truth, mobile from the shared store. Sites must NOT read a
 * global auth store directly: the web app keeps its own store and never
 * populates the shared one, so reading it pinned `isLoading: true` forever.
 */
export function useAuth() {
  const { auth, login, logout } = useSitesContext();
  return {
    user: auth.user,
    isAuthenticated: auth.isAuthenticated,
    isLoading: auth.isLoading,
    error: auth.error,
    login,
    logout,
  };
}
