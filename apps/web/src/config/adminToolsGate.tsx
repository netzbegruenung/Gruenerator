import { type ComponentType } from 'react';

import NotFound from '../components/pages/NotFound';
import { useAuthStore } from '../stores/authStore';

import { CURRENT_PRODUCT } from './product';
import { type ToolId } from './toolRegistry';

/**
 * The one web gate for tools that are visible only to instance admins for now:
 * tile, search entry and routes. The server holds the real gate where the tool
 * has an API. To open a tool up, drop its row here and unwrap its routes.
 *
 * - `parteitage`: until the system-media volume is live (Salt #5527); API gate
 *   `PARTEITAGE_ADMIN_ONLY` in `services/parteitage/adminOnlyGate.ts`.
 * - `studio-ki-schnitt`: test phase; API gate `requireInstanceAdminMiddleware`
 *   on `/api/video-ai` in `routes.ts`.
 * - `meetings`: test phase; API gate `MEETINGS_ADMIN_ONLY` on `/api/meetings`
 *   and `/api/calendar` in `routes.ts`. Also drop `isAdmin` around the entry in `menuData.tsx` and in `App.tsx`.
 * - `terminumfragen`: test phase; API gate `SCHEDULE_POLLS_ADMIN_ONLY` in
 *   `services/schedulePolls/adminOnlyGate.ts`. Its path lies under `/meetings`, so
 *   opening it before Meetings also needs an exception there. `/termine/:token`,
 *   where people answer, is open to everybody with the link.
 *   Reisekosten are open to everybody too: once Meetings opens, `/reisekosten`
 *   can redirect for all (`ReisekostenListPage`) and its Experimente tile can go.
 *
 * A product with a path list of its own is not gated: naming the path there is
 * its decision to serve the page to everybody, and what it does not name has no
 * route to begin with.
 */
const HAS_GATE = CURRENT_PRODUCT.webPaths === null;

const ADMIN_ONLY_TOOLS = [
  { id: 'parteitage', path: '/parteitage' },
  { id: 'studio-ki-schnitt', path: '/studio/ki-schnitt' },
  { id: 'meetings', path: '/meetings' },
  { id: 'terminumfragen', path: '/meetings/termine' },
] as const satisfies readonly { id: ToolId; path: string }[];

export const isAdminOnlyTool = (id: string): boolean => ADMIN_ONLY_TOOLS.some((t) => t.id === id);

export const isAdminOnlyPath = (path: string): boolean =>
  HAS_GATE && ADMIN_ONLY_TOOLS.some((t) => path === t.path || path.startsWith(`${t.path}/`));

/** Strict `=== true`: a missing field on a stale persisted user means "no". */
export const useCanSeeAdminTools = (): boolean => useAuthStore((s) => s.user?.is_admin === true);

/** Whether the person may create Terminumfragen; answering is open to everybody. */
export const useCanManagePolls = (): boolean => useCanSeeAdminTools() || !HAS_GATE;

/** Wraps an admin-only page: everyone else gets the normal not-found page. */
export function withAdminToolGate<P extends object>(Page: ComponentType<P>) {
  const Gated = (props: P) => {
    const allowed = useCanSeeAdminTools() || !HAS_GATE;
    return allowed ? <Page {...props} /> : <NotFound />;
  };
  return Gated;
}
