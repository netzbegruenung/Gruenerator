/**
 * Boot-time backfill: encrypt Wolke share links that were saved before
 * `linkCodec.ts` existed (plain-text `share_link`/`share_token` inside
 * `profiles.nextcloud_share_links`).
 *
 * Every write through `NextcloudShareManager` already stores the encrypted
 * form; this only reaches profiles nobody touched since. Each profile goes
 * through `reencryptShareLinks`, i.e. the same row lock as every other
 * writer. Idempotent by construction: the query only finds plain-text
 * entries, so once a profile is done it never matches again.
 *
 * DRY RUN until `APPLY` is `true` — deliberately a code constant, not an env
 * switch (same as `trashPurgeService.ts`). The step is one-way: code from
 * before this change reads only plain `share_link` and would see no
 * connections at all after a rollback. Flip it once the tolerant reader has
 * been deployed and there is no plan to roll back.
 */

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { NextcloudShareManager } from '../../utils/integrations/nextcloud/shareManager.js';
import { createLogger } from '../../utils/logger.js';
import { hasDedicatedCredentialKey } from '../../utils/validation/encryption.js';

const log = createLogger('encryptWolkeShareLinks');

const APPLY = false;

export async function encryptWolkeShareLinks(): Promise<void> {
  // Without a dedicated key the codec writes plain text anyway (`linkCodec.ts`).
  if (!hasDedicatedCredentialKey()) {
    log.info('CREDENTIAL_ENCRYPTION_KEY not set, Wolke share links stay unencrypted');
    return;
  }
  const postgres = getPostgresInstance();
  const rows = await postgres.query<{ id: string }>(
    `SELECT id FROM profiles
     WHERE jsonb_typeof(nextcloud_share_links) = 'array'
       AND jsonb_path_exists(
         nextcloud_share_links,
         '$[*] ? (exists(@.share_link) || exists(@.share_token) || exists(@.password))'
       )`,
    [],
    { table: 'profiles' }
  );
  if (!rows?.length) return;

  if (!APPLY) {
    log.info(`[dry run] ${rows.length} profile(s) still hold plain-text Wolke share links`);
    return;
  }

  let done = 0;
  for (const { id } of rows) {
    try {
      await NextcloudShareManager.reencryptShareLinks(id);
      done++;
    } catch (error) {
      log.warn(`could not encrypt share links of profile ${id}`, error);
    }
  }
  log.info(`encrypted Wolke share links of ${done}/${rows.length} profile(s)`);
}
