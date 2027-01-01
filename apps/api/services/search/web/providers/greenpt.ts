/**
 * GreenPT link search as a chain engine: ranked links with a ~155-char
 * description, no dates, no domain scope, no page text. It stands behind Staan
 * and takes over the searches that can do without those. Excludes are applied after the
 * call, with a little headroom so the filter does not eat the count; nothing
 * left after filtering is a failure, not an answer.
 */

import { greenptConfigured } from '../../greenpt/client.js';
import { greenptWebSearch, GREENPT_MAX_RESULTS } from '../../greenpt/search.js';
import { excludedBy } from '../hosts.js';
import { type ProviderAdapter } from '../types.js';

/** Headroom so a block list does not cost the caller its requested count. */
const EXCLUDE_HEADROOM = 5;

export const greenptAdapter: ProviderAdapter = {
  available: greenptConfigured,
  unsupported(req) {
    // `standard` is served with snippets: passages are a quality, not a promise,
    // and refusing it would leave the normal case without any engine when Staan
    // is down. `deep` exists for page text and has no snippet equivalent.
    if (req.depth === 'deep') return 'deep';
    if (req.includeDomains?.length) return 'domain scope';
    if (req.fromDate || req.toDate) return 'time window';
    if (req.maxResults > GREENPT_MAX_RESULTS) return `>${GREENPT_MAX_RESULTS} results`;
    return null;
  },
  async search(req) {
    const results = await greenptWebSearch({
      query: req.query,
      maxResults: Math.min(
        req.maxResults + (req.excludeDomains?.length ? EXCLUDE_HEADROOM : 0),
        GREENPT_MAX_RESULTS
      ),
      country: req.locale === 'de-AT' ? 'at' : 'de',
    });
    const excluded = excludedBy(req.excludeDomains);
    const hits = results
      .filter((r) => !excluded(r.url))
      .map((r) => ({
        title: r.title,
        url: r.url,
        content: r.description ?? '',
        fullText: null,
        date: null,
      }));
    if (hits.length === 0) throw new Error('GreenPT: every hit was on the block list');
    return hits;
  },
};
