/**
 * ts-rest contract for the Mail-Eingang (`/api/mail-inbox`). Auth and the
 * feature switch sit on the prefix (routes.ts); the user is always the
 * authenticated one, and somebody else's id answers 404. With the feature not
 * configured on the server, every route answers 404.
 *
 * 403 is not declared: it comes from the prefix gates (admin-only phase, early
 * access) in their own shape, not in `mailInboxErrorSchema`.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  mailInboxAddressSchema,
  mailInboxAddSenderBodySchema,
  mailInboxConfirmSenderBodySchema,
  mailInboxErrorSchema,
  mailInboxMessageSchema,
  mailInboxMessagesSchema,
  mailInboxOverviewSchema,
  mailInboxSenderConflictSchema,
  mailInboxSenderSchema,
} from '../schemas/mailInbox.js';

const c = initContract();

const idParams = z.object({ id: z.guid() });

const errors = {
  401: mailInboxErrorSchema,
  404: mailInboxErrorSchema,
  500: mailInboxErrorSchema,
} as const;

export const mailInboxContract = c.router(
  {
    overview: {
      method: 'GET',
      path: '/api/mail-inbox',
      responses: { 200: mailInboxOverviewSchema, ...errors },
      summary: 'Own address and senders; the first call creates the address',
    },
    replaceAddress: {
      method: 'POST',
      path: '/api/mail-inbox/address',
      body: c.noBody(),
      responses: { 200: mailInboxAddressSchema, ...errors },
      summary: 'Replace the own address with a new one',
    },
    addSender: {
      method: 'POST',
      path: '/api/mail-inbox/senders',
      body: mailInboxAddSenderBodySchema,
      responses: {
        200: mailInboxSenderSchema,
        409: mailInboxSenderConflictSchema,
        429: mailInboxErrorSchema,
        ...errors,
      },
      summary: 'Add a sender and mail it a confirm link',
    },
    removeSender: {
      method: 'DELETE',
      path: '/api/mail-inbox/senders/:id',
      pathParams: idParams,
      body: c.noBody(),
      responses: { 204: c.noBody(), ...errors },
      summary: 'Remove an own sender',
    },
    /** 410: the link is used up or older than a day. */
    confirmSender: {
      method: 'POST',
      path: '/api/mail-inbox/senders/confirm',
      body: mailInboxConfirmSenderBodySchema,
      responses: { 200: mailInboxSenderSchema, 410: mailInboxErrorSchema, ...errors },
      summary: 'Confirm a sender with the token from the mail',
    },
    messages: {
      method: 'GET',
      path: '/api/mail-inbox/messages',
      query: z.object({ before: z.string().max(100).optional() }),
      responses: { 200: mailInboxMessagesSchema, ...errors },
      summary: 'Received mails, newest first',
    },
    /** :ref = the slug suffix or the uuid. No `<name>-<suffix>`: the name would be the subject. */
    message: {
      method: 'GET',
      path: '/api/mail-inbox/messages/:ref',
      pathParams: z.object({ ref: z.string().min(1).max(200) }),
      responses: { 200: mailInboxMessageSchema, ...errors },
      summary: 'One mail',
    },
    trashMessage: {
      method: 'DELETE',
      path: '/api/mail-inbox/messages/:id',
      pathParams: idParams,
      body: c.noBody(),
      responses: { 204: c.noBody(), ...errors },
      summary: 'Move an own mail to the Papierkorb',
    },
  },
  { pathPrefix: '' }
);
