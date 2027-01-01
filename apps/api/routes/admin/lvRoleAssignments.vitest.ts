import { expect, it, vi } from 'vitest';

import { lvAdminAssignmentContractRouter } from './lvAdminAssignmentContractRouter.js';

vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin: async () => false }));
vi.mock('../../utils/getAuthedUser.js', () => ({ getAuthedUser: () => ({ id: 'local-admin' }) }));
vi.mock('../../services/landesverband/roleAssignments.js', () => ({}));

it.each(['listPeople', 'assignRole', 'revokeRole'] as const)(
  'requires instance admin for %s',
  async (operation) => {
    // Only the request is needed before the authorization gate.
    const handler = lvAdminAssignmentContractRouter[operation] as (
      args: unknown
    ) => Promise<{ status: number }>;
    expect((await handler({ req: {} })).status).toBe(403);
  }
);
