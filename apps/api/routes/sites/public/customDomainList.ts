/**
 * `GET /_site/custom-domains` — the own domains the host must serve, one per line. Read by the
 * Salt timer that fetches a certificate and writes an nginx server block for each name, and
 * removes both once a name drops out. No auth: every name on it is a public Website.
 * An error answers 503, never an empty list, so a hiccup cannot make the host drop every domain.
 */
import { type RequestHandler } from 'express';

import { listCertifiedHosts } from '../../../services/sites/customDomains.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('customDomainList');

export const CUSTOM_DOMAIN_LIST_PATH = '/_site/custom-domains';

export const customDomainListHandler: RequestHandler = async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const hosts = await listCertifiedHosts();
    res.type('text/plain').send(hosts.map((h) => `${h}\n`).join(''));
  } catch (error: unknown) {
    log.error('listing own domains failed:', error);
    res.status(503).end();
  }
};
