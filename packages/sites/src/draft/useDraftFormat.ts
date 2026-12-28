import { type SiteFormat } from '@gruenerator/contracts';

import { useDraft } from './SiteDraftContext';

/** The form of the open site; null for a website. */
export function useDraftFormat(): SiteFormat | null {
  return useDraft((d) => d.format ?? null);
}
