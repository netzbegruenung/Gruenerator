import { checkSiteHandle, siteHandleCandidates } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';

async function isFree(handle: string): Promise<boolean> {
  if (!checkSiteHandle(handle).ok) return false;
  try {
    const res = await getContractsClient().sites.checkSubdomain({ query: { subdomain: handle } });
    return res.status !== 200 || res.body.available;
  } catch {
    // Unreachable check: creating the site checks again and says so.
    return true;
  }
}

/**
 * The first free address from the name (`anna`, `anna-2`, …), past the account's own ones. A
 * form says what it is first: `anna`, `anna-links`, `anna-links-2`, …
 * The address can be changed in the editor; nobody is asked for it here.
 */
export async function pickHandle(
  base: string,
  own: readonly string[],
  suffix?: 'links' | 'karte'
): Promise<string> {
  for (const candidate of siteHandleCandidates(base, suffix)) {
    if (!own.includes(candidate) && (await isFree(candidate))) return candidate;
  }
  return base;
}
