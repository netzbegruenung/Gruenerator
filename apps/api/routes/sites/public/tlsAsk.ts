/**
 * `GET /_site/tls-ask?domain=<name>` — Caddy's on-demand TLS `ask` (Salt): 200 means "issue a
 * certificate for this name", anything else refuses it. Without the check anyone could point a
 * name at the Caddy IP and make us burn the Let's Encrypt rate limits. No auth: the answer only
 * says whether a public Website is served on that name, which DNS already tells everyone.
 */
import { type RequestHandler } from 'express';

import { isTlsHostAllowed } from '../../../services/sites/customDomains.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('tlsAsk');

export const TLS_ASK_PATH = '/_site/tls-ask';

export const tlsAskHandler: RequestHandler = async (req, res) => {
  const domain = typeof req.query.domain === 'string' ? req.query.domain : '';
  res.set('Cache-Control', 'no-store');
  try {
    res.status((await isTlsHostAllowed(domain)) ? 200 : 404).end();
  } catch (error: unknown) {
    log.error(`ask for ${domain} failed:`, error);
    res.status(503).end();
  }
};
