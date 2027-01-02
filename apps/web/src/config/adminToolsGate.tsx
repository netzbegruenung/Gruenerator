import { type EarlyAccessFeature } from '@gruenerator/contracts';
import { type ComponentType, useMemo } from 'react';

import withAuthRequired from '../components/common/LoginRequired/withAuthRequired';
import NotFound from '../components/pages/NotFound';
import { isGranted, useEarlyAccess } from '../features/next/useEarlyAccess';
import { useAuthStore } from '../stores/authStore';

import { CURRENT_PRODUCT, servesPath } from './product';
import { type ToolId } from './toolRegistry';

/**
 * The one web gate for tools that are not open to everybody: tile, search
 * entry, menu entry and routes. Who may use one is the server's answer
 * (`hasEarlyAccess`): an instance admin sets per country under `/admin/next`
 * whether only admins, the people unlocked on „Next“ or everybody may. To open a
 * tool, set its stage there; a row leaves here only when its gate is removed for
 * good, together with the one in the API.
 *
 * Instance admins see every row without asking. `/termine/:token`, where people
 * answer a poll, and Reisekosten are open to everybody.
 *
 * A product with a path list of its own is not gated: naming the path there is
 * its decision to serve the page to everybody, and what it does not name is there
 * for nobody, instance admins included.
 */
const HAS_GATE = CURRENT_PRODUCT.webPaths === null;

const GATED_TOOLS = [
  { id: 'parteitage', path: '/parteitage' },
  { id: 'studio-ki-schnitt', path: '/studio/ki-schnitt' },
  { id: 'meetings', path: '/meetings' },
  { id: 'kalender', path: '/meetings/kalender' },
  { id: 'terminumfragen', path: '/meetings/termine' },
  { id: 'mail-eingang', path: '/mail-eingang' },
] as const satisfies readonly { id: ToolId & EarlyAccessFeature; path: string }[];

export type GatedToolId = (typeof GATED_TOOLS)[number]['id'];

const ALL_TOOLS: ReadonlySet<GatedToolId> = new Set(GATED_TOOLS.map(({ id }) => id));
const SERVED_TOOLS: ReadonlySet<GatedToolId> = new Set(
  GATED_TOOLS.filter(({ path }) => servesPath(path)).map(({ id }) => id)
);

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
  const { data, isLoading } = useEarlyAccess(!isAdmin);
  const tools = useMemo<ReadonlySet<GatedToolId>>(() => {
    if (!HAS_GATE) return SERVED_TOOLS;
    if (isAdmin) return ALL_TOOLS;
    return new Set(GATED_TOOLS.map(({ id }) => id).filter((id) => isGranted(data, id)));
  }, [isAdmin, data]);
  return { tools, isLoading };
}

export const useMayUseTool = (id: GatedToolId): boolean => useAllowedTools().tools.has(id);

export type TerminePath = '/meetings' | '/meetings/kalender' | '/meetings/termine';

/** Where „Termine“ starts for this person; null without a tool in it. */
export function useTerminePath(): TerminePath | null {
  const { tools } = useAllowedTools();
  // Another product has an entry of its own for what it serves of „Termine“.
  if (!HAS_GATE) return null;
  if (tools.has('meetings')) return '/meetings';
  if (tools.has('kalender')) return '/meetings/kalender';
  return tools.has('terminumfragen') ? '/meetings/termine' : null;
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
