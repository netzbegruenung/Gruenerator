/**
 * ts-rest router for Grünerator Wrapped (`/api/wrapped`, plus the admin-token
 * compute run under `/api/internal/wrapped`). Logic lives in services/wrapped/.
 *
 * A Landesverband story is listed only when this instance offers the LV's
 * notebook, and a direct link resolves only when the notebook does — the same
 * two questions the notebook pages ask (hidden LVs stay out of the list,
 * links keep working; blocked ones 404).
 */
import {
  WRAPPED_EDITION,
  wrappedContract,
  wrappedLvSchema,
  wrappedPlatformSchema,
  type LandesverbandId,
} from '@gruenerator/contracts';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { NOTEBOOK_GATE } from '../../config/notebookCollectionMap.js';
import { runWrappedCompute } from '../../services/wrapped/compute.js';
import { listSnapshots, PLATFORM_REF, readSnapshot } from '../../services/wrapped/snapshotStore.js';
import { computeUserWrapped } from '../../services/wrapped/userWrapped.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('wrappedContract');
const s = initServer();

function notebookOf(lvId: string): string | null {
  return LANDESVERBAENDE.find((lv) => lv.id === lvId)?.notebookId ?? null;
}

/** `?preview=1` shows drafts to instance admins and is silently ignored for everyone else. */
async function wantsDrafts(req: { user?: unknown }, preview: '1' | undefined): Promise<boolean> {
  if (preview !== '1') return false;
  const user = getAuthedUser(req);
  return isInstanceAdmin(user.id, user.email);
}

function failure(error: unknown, what: string) {
  log.error(`[wrapped] ${what} failed:`, error);
  return { status: 500 as const, body: { error: `Failed to load ${what}` } };
}

export const wrappedContractRouter = s.router(wrappedContract, {
  getIndex: async ({ req, query }) => {
    try {
      const includeDrafts = await wantsDrafts(req, query.preview);
      const snapshots = await listSnapshots(WRAPPED_EDITION.id, { includeDrafts });

      let platform = null;
      const stories: Array<{ lvId: LandesverbandId; name: string }> = [];
      for (const snapshot of snapshots) {
        if (snapshot.ref === PLATFORM_REF) {
          const parsed = wrappedPlatformSchema.safeParse(snapshot.payload);
          if (parsed.success) platform = parsed.data;
          else log.warn('[wrapped] stored platform story does not parse');
          continue;
        }
        const notebookId = notebookOf(snapshot.ref);
        if (!notebookId || !NOTEBOOK_GATE.isImplicitlySearchable(notebookId)) continue;
        const parsed = wrappedLvSchema.safeParse(snapshot.payload);
        if (parsed.success) stories.push({ lvId: parsed.data.lvId, name: parsed.data.name });
      }
      stories.sort((a, b) => a.name.localeCompare(b.name, 'de'));

      return {
        status: 200 as const,
        body: {
          edition: WRAPPED_EDITION.id,
          from: WRAPPED_EDITION.from,
          to: WRAPPED_EDITION.to,
          usageFrom: WRAPPED_EDITION.usageFrom,
          platform,
          stories,
        },
      };
    } catch (error) {
      return failure(error, 'wrapped index');
    }
  },

  getMe: async ({ req, res }) => {
    try {
      const body = await computeUserWrapped(getAuthedUser(req).id);
      res.setHeader('Cache-Control', 'private, no-store');
      return { status: 200 as const, body };
    } catch (error) {
      return failure(error, 'personal wrapped');
    }
  },

  getLv: async ({ req, params, query }) => {
    try {
      const notebookId = notebookOf(params.lvId);
      const notFound = { status: 404 as const, body: { error: 'No Wrapped story for this LV' } };
      if (!notebookId || !NOTEBOOK_GATE.isResolvable(notebookId)) return notFound;

      const includeDrafts = await wantsDrafts(req, query.preview);
      const stored = await readSnapshot(WRAPPED_EDITION.id, params.lvId, { includeDrafts });
      const parsed = wrappedLvSchema.safeParse(stored);
      return parsed.success ? { status: 200 as const, body: parsed.data } : notFound;
    } catch (error) {
      return failure(error, 'LV wrapped');
    }
  },

  compute: async ({ body }) => {
    try {
      return { status: 200 as const, body: await runWrappedCompute(body) };
    } catch (error) {
      return failure(error, 'wrapped compute');
    }
  },
});

/** Mount after `/api/wrapped` (requireAuth) and `/api/internal` (requireAdminToken). */
export function mountWrappedContractRouter(app: Application): void {
  createExpressEndpoints(wrappedContract, wrappedContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'wrappedContract'),
  });
}
