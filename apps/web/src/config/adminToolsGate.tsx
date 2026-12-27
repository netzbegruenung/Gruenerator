import { type ComponentType, useMemo } from 'react';

import withAuthRequired from '../components/common/LoginRequired/withAuthRequired';
import NotFound from '../components/pages/NotFound';
import { useEarlyAccess } from '../features/next/useEarlyAccess';
import { useAuthStore } from '../stores/authStore';

import { type ToolId } from './toolRegistry';

/**
 * The one web gate for tools that are not open to everybody yet: tile, search
 * entry, menu entry and routes. The server holds the real gate where the tool
 * has an API. To open a tool up, drop its row here and unwrap its routes.
 *
 * Instance admins see every row. With `earlyAccess`, so does whoever was
 * unlocked for it on „Next“ (`/next`, `hasEarlyAccess` in the API); the id is
 * the feature's id there. Set it only once the API asks `requireEarlyAccess`.
 *
 * - `parteitage`: until the system-media volume is live (Salt #5527); API gate
 *   `PARTEITAGE_ADMIN_ONLY` in `services/parteitage/adminOnlyGate.ts`.
 * - `studio-ki-schnitt`: test phase; API gate `requireInstanceAdminMiddleware`
 *   on `/api/video-ai` in `routes.ts`.
 * - `meetings`: test phase; API gate `MEETINGS_ADMIN_ONLY` on `/api/meetings`
 *   in `routes.ts`.
 * - `kalender`: test phase; API gate on `/api/calendar` in `routes.ts`, plus
 *   chat, MCP and the subscription link. Recordings show in it only with `meetings`.
 * - `terminumfragen`: test phase; API gate `SCHEDULE_POLLS_ADMIN_ONLY` in
 *   `services/schedulePolls/adminOnlyGate.ts`. `/termine/:token`, where people
 *   answer, is open to everybody with the link.
 *   Reisekosten are open to everybody too: once „Termine“ opens, `/reisekosten`
 *   can redirect for all (`ReisekostenListPage`) and its Experimente tile can go.
 */
const GATED_TOOLS = [
  { id: 'parteitage', path: '/parteitage' },
  { id: 'studio-ki-schnitt', path: '/studio/ki-schnitt' },
  { id: 'meetings', path: '/meetings' },
  { id: 'kalender', path: '/meetings/kalender', earlyAccess: true },
  { id: 'terminumfragen', path: '/meetings/termine' },
] as const satisfies readonly { id: ToolId; path: string; earlyAccess?: true }[];

export type GatedToolId = (typeof GATED_TOOLS)[number]['id'];

const ALL_TOOLS: ReadonlySet<GatedToolId> = new Set(GATED_TOOLS.map(({ id }) => id));

/** The gated tool a path belongs to, the closest one if they are nested; null for an open path. */
export function gatedToolOf(path: string): GatedToolId | null {
  const matches = GATED_TOOLS.filter((t) => path === t.path || path.startsWith(`${t.path}/`));
  return matches.sort((a, b) => b.path.length - a.path.length)[0]?.id ?? null;
}

/** Strict `=== true`: a missing field on a stale persisted user means "no". */
export const useCanSeeAdminTools = (): boolean => useAuthStore((s) => s.user?.is_admin === true);

/** The gated tools this person may use. While that is loading, none. */
export function useAllowedTools(): { tools: ReadonlySet<GatedToolId>; isLoading: boolean } {
  const isAdmin = useCanSeeAdminTools();
  const { data: entries, isLoading } = useEarlyAccess(!isAdmin);
  const tools = useMemo<ReadonlySet<GatedToolId>>(() => {
    if (isAdmin) return ALL_TOOLS;
    const granted = new Set<string>(
      (entries ?? []).filter(({ status }) => status === 'granted').map(({ feature }) => feature)
    );
    return new Set(
      GATED_TOOLS.filter((t) => 'earlyAccess' in t && granted.has(t.id)).map(({ id }) => id)
    );
  }, [isAdmin, entries]);
  return { tools, isLoading };
}

export const useMayUseTool = (id: GatedToolId): boolean => useAllowedTools().tools.has(id);

/** Where „Termine“ starts for this person; null without a tool in it. */
export function useTerminePath(): '/meetings' | '/meetings/kalender' | null {
  const { tools } = useAllowedTools();
  if (tools.has('meetings')) return '/meetings';
  return tools.has('kalender') ? '/meetings/kalender' : null;
}

/** Wraps a page of the given tools (one is enough): everyone else gets the normal not-found page. */
export function withAdminToolGate<P extends Record<string, unknown>>(
  Page: ComponentType<P>,
  ...ids: [GatedToolId, ...GatedToolId[]]
) {
  const Gated = (props: P) => {
    const { tools, isLoading } = useAllowedTools();
    if (ids.some((id) => tools.has(id))) return <Page {...props} />;
    // Not found only once that is certain, or a grant would flash the wrong page.
    return isLoading ? null : <NotFound />;
  };
  // Signed out, nobody can tell yet: the link in the unlock mail leads to the sign-in.
  return withAuthRequired(Gated);
}
