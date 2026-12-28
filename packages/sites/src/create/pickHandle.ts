import { checkSiteHandle, SITE_HANDLE_MAX } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';

/** Tries before the address is left to the server to refuse. */
const HANDLE_TRIES = 20;

function withEnding(base: string, ending: string): string {
  if (ending === '') return base;
  // A cut right after a hyphen would leave two in a row.
  return `${base.slice(0, SITE_HANDLE_MAX - ending.length).replace(/-$/, '')}${ending}`;
}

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
  const endings = suffix ? ['', `-${suffix}`] : [''];
  for (let n = 2; endings.length < HANDLE_TRIES; n++) {
    endings.push(suffix ? `-${suffix}-${n}` : `-${n}`);
  }
  for (const ending of endings) {
    const candidate = withEnding(base, ending);
    if (!own.includes(candidate) && (await isFree(candidate))) return candidate;
  }
  return base;
}
