/**
 * ts-rest router for the Wrapped admin page (`/admin/wrapped`): the stories of
 * the current edition with their state, and the run that checks (`dry`),
 * computes (`compute`, drafts) or publishes (`publish`) them. The run is the
 * same `runWrappedCompute` the stories have always been written with.
 *
 * `requireAuth` sits at the prefix `/api/auth/admin/wrapped` (routes.ts);
 * every handler checks `requireInstanceAdmin` itself.
 */
import {
  WRAPPED_EDITION,
  adminWrappedContract,
  landesverbandIdSchema,
  type WrappedAdminSnapshot,
} from '@gruenerator/contracts';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { WRAPPED_ADMIN_ONLY } from '../../services/wrapped/adminOnlyGate.js';
import { runWrappedCompute } from '../../services/wrapped/compute.js';
import { listSnapshots, PLATFORM_REF } from '../../services/wrapped/snapshotStore.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application, Request } from 'express';

const log = createLogger('adminWrappedContractRouter');

const FORBIDDEN = { status: 403 as const, body: { error: 'Keine Admin-Berechtigung.' } };

const s = initServer();

async function adminId(req: Request): Promise<string | null> {
  const user = getAuthedUser(req);
  return (await requireInstanceAdmin(user.id, user.email)) ? user.id : null;
}

function storyName(ref: string): string {
  if (ref === PLATFORM_REF) return 'Plattform';
  return LANDESVERBAENDE.find((lv) => lv.id === ref)?.title ?? ref;
}

export const adminWrappedContractRouter = s.router(adminWrappedContract, {
  getStatus: async ({ req }) => {
    if (!(await adminId(req))) return FORBIDDEN;
    try {
      const stored = await listSnapshots(WRAPPED_EDITION.id, { includeDrafts: true });
      const byRef = new Map(stored.map((snapshot) => [snapshot.ref, snapshot]));
      // Every story the run can write, stored or not, so a missing one shows up.
      const refs = [PLATFORM_REF, ...landesverbandIdSchema.options];
      const snapshots: WrappedAdminSnapshot[] = refs.map((ref) => {
        const snapshot = byRef.get(ref);
        return {
          ref,
          name: storyName(ref),
          computedAt: snapshot?.computedAt.toISOString() ?? null,
          publishedAt: snapshot?.publishedAt?.toISOString() ?? null,
        };
      });
      return {
        status: 200 as const,
        body: {
          edition: WRAPPED_EDITION.id,
          from: WRAPPED_EDITION.from,
          to: WRAPPED_EDITION.to,
          adminOnly: WRAPPED_ADMIN_ONLY,
          snapshots,
        },
      };
    } catch (error) {
      log.error('[adminWrapped.getStatus] failed:', error);
      return {
        status: 500 as const,
        body: { error: 'Wrapped-Stand konnte nicht geladen werden.' },
      };
    }
  },

  run: async ({ req, body }) => {
    const admin = await adminId(req);
    if (!admin) return FORBIDDEN;
    try {
      log.info(
        `admin ${admin} runs wrapped ${body.action}${body.lv ? ` (${body.lv})` : ''}${
          body.omit?.length ? ` omit=${body.omit.join(',')}` : ''
        }`
      );
      return { status: 200 as const, body: await runWrappedCompute(body) };
    } catch (error) {
      log.error('[adminWrapped.run] failed:', error);
      return { status: 500 as const, body: { error: 'Der Wrapped-Lauf ist fehlgeschlagen.' } };
    }
  },
});

export function mountAdminWrappedContractRouter(app: Application): void {
  createExpressEndpoints(adminWrappedContract, adminWrappedContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'adminWrappedContract'),
  });
}
