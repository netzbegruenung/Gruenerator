/**
 * Mails a content-sync finding once, when it appears — not every run.
 *
 * Called after each recorded run. Off unless an instance admin switched mails
 * on in the admin panel; the reported keys live in `content_sync_settings`, so
 * a finding that disappears and comes back later is mailed again.
 */
import { env } from '../../config/env.js';
import { toError } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';
import { sendContentSyncFindingsEmail } from '../email/emailService.js';

import {
  claimUnreportedFindings,
  isContentSyncEmailEnabled,
  loadContentSyncHealth,
} from './contentSyncRunLog.js';

const log = createLogger('contentSyncFindingMail');

/**
 * Never throws: a failed mail must not fail the sync. `fallbackEmail` is the
 * address CI passes along, because the server may not have its own.
 */
export async function mailNewContentSyncFindings(fallbackEmail?: string): Promise<void> {
  try {
    const to = env.CONTENT_SYNC_EMAIL || fallbackEmail;
    if (!to || !(await isContentSyncEmailEnabled())) return;
    const { findings } = await loadContentSyncHealth();
    const fresh = new Set(await claimUnreportedFindings(findings.map((f) => f.key)));
    if (fresh.size === 0) return;
    const sent = await sendContentSyncFindingsEmail(to, {
      findings: findings.filter((f) => fresh.has(f.key)),
    });
    log.info(`Content sync findings mail: ${fresh.size} new — ${sent ? 'sent' : 'SMTP off'}`);
  } catch (error) {
    log.warn(`Content sync findings mail failed (non-fatal): ${toError(error).message}`);
  }
}
