/**
 * Which background job runs in which process.
 *
 * `PROCESS_ROLE` splits one image into two containers: `web` answers requests,
 * `jobs` drains the queues. Most jobs find their work in Postgres, Redis or on
 * the shared uploads volume, so it does not matter which process runs them. A job
 * that fills or reads memory of its own process cannot move: it stays where that
 * memory is used.
 *
 * Every `startJob` in `server.ts` needs an entry here, or it does not compile.
 */
import { isAllowed, type ProductDefinition } from '@gruenerator/shared/products';

import { type ProcessRole } from './env.js';

/** `every`: in each role, because each process feeds or reads its own copy. */
type JobHome = 'jobs' | 'web' | 'every';

const JOB_HOME = {
  // Master jobs: one process only (`MASTER_JOBS` in server.ts).
  exportCleanup: 'jobs',
  uploadsCleanup: 'jobs',
  notebookLinkCleanup: 'jobs',
  trashPurge: 'jobs',
  temporaryThreadSweeper: 'jobs',
  schedulePollSweeper: 'jobs',
  supportThreadSweeper: 'jobs',
  sharepicQualitySweeper: 'jobs',
  pushDeviceSweeper: 'jobs',
  customDomainCheck: 'jobs',
  domainOrderSync: 'jobs',
  notificationCleanup: 'jobs',
  deepResearchCleanup: 'jobs',
  modelLatencyCleanup: 'jobs',
  mailInboxFetch: 'jobs',

  // Worker jobs: any number of processes, each item is claimed.
  boardAgent: 'jobs',
  cardDueReminder: 'jobs',
  calendarNotice: 'jobs',
  boardSchedule: 'jobs',
  recurringTask: 'jobs',
  friend: 'jobs',
  documentIngest: 'jobs',
  collabSearchIndex: 'jobs',
  documentMeta: 'jobs',
  explainableImage: 'jobs',
  podcast: 'jobs',
  meetings: 'jobs',
  videoAi: 'jobs',
  videoAiRender: 'jobs',
  contentSync: 'jobs',

  // One memory sample per process for /admin/speicher.
  memoryRecorder: 'every',
  // Writes the latencies this process measured; both roles call models.
  modelLatencyRollup: 'every',
  // The docs index the chat tools search; board agents and recurring tasks use them too.
  docsIndexRefresh: 'every',

  // Own domains the sites host gate looks up on each request.
  customHostRefresh: 'web',
  // Filter options of the research page.
  researchFilterCache: 'web',
} as const satisfies Record<string, JobHome>;

export type JobName = keyof typeof JOB_HOME;

export const JOB_NAMES = Object.keys(JOB_HOME) as JobName[];

export function runsJob(
  role: ProcessRole,
  product: Pick<ProductDefinition, 'jobs'>,
  name: JobName
): boolean {
  if (!isAllowed(product.jobs, name)) return false;
  const home: JobHome = JOB_HOME[name];
  return role === 'all' || home === 'every' || home === role;
}
