/**
 * `POST /api/payments/mollie/site-domains` — Mollie calls this when a domain payment changes.
 * The body carries only `id=tr_…`; the state is read back from Mollie (`syncOrderByPayment`), so
 * the call needs no auth. Always 200: an unknown id must not tell anything, and a failed step is
 * picked up by the background sync anyway.
 */
import { type RequestHandler } from 'express';

import { syncOrderByPayment } from '../../../services/sites/domainOrders.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('molliePaymentWebhook');

const PAYMENT_ID = /^tr_[A-Za-z0-9]{4,64}$/;

export const molliePaymentWebhookHandler: RequestHandler = async (req, res) => {
  const id = (req.body as { id?: unknown } | undefined)?.id;
  if (typeof id === 'string' && PAYMENT_ID.test(id)) {
    try {
      await syncOrderByPayment(id);
    } catch (error: unknown) {
      log.warn(`sync for payment ${id} failed, the background sync retries:`, error);
    }
  }
  res.status(200).end();
};
