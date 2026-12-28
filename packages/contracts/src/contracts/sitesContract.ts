/**
 * ts-rest contract for the candidate-site builder CRUD endpoints.
 *
 * The JSON CRUD surface consumed by packages/sites (useSite): list, by-handle,
 * create, update, publish, check-subdomain, delete. An account may own up to
 * SITES_PER_ACCOUNT_MAX live sites.
 *
 * POST /api/sites/generate (streamed generation) is contracted below; its 200 is SSE.
 *
 * Authentication: all routes here require auth. routes.ts applies requireAuth
 * for /api/sites before this router is mounted.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import { siteChatbotResponseSchema, siteChatbotSettingsSchema } from '../schemas/siteChatbot.js';
import {
  orderSiteDomainBodySchema,
  orderSiteDomainResponseSchema,
  searchSiteDomainOffersBodySchema,
  siteDomainAuthCodeResponseSchema,
  siteDomainCheckoutResponseSchema,
  siteDomainOffersResponseSchema,
  siteDomainPurchaseResponseSchema,
} from '../schemas/siteDomainOrders.js';
import { setSiteDomainBodySchema, siteDomainResponseSchema } from '../schemas/siteDomains.js';
import { siteGenerateBodySchema } from '../schemas/siteGeneration.js';
import {
  setSiteEasyTextBodySchema,
  setSiteTranslationTextBodySchema,
  siteEasyTextResponseSchema,
  siteLanguageSchema,
  siteLanguagesResponseSchema,
  siteTranslationTextsResponseSchema,
  siteVersionLanguageSchema,
  updateSiteLanguagesBodySchema,
} from '../schemas/siteLanguages.js';
import { siteUndoBodySchema } from '../schemas/siteOps.js';
import {
  mySiteResponseSchema,
  siteByHandleResponseSchema,
  siteDraftStatusSchema,
  siteListResponseSchema,
  siteResponseSchema,
  createSiteBodySchema,
  updateUserSiteBodySchema,
  publishSiteBodySchema,
  renameSiteBodySchema,
  checkSubdomainResponseSchema,
  deleteSiteResponseSchema,
  sitesErrorSchema,
  sitePublishErrorSchema,
  siteMembersResponseSchema,
  setSiteMemberBodySchema,
  siteMemberErrorSchema,
  siteGroupsResponseSchema,
  setSiteGroupBodySchema,
} from '../schemas/sites.js';

const c = initContract();

export const sitesContract = c.router({
  /**
   * POST /api/sites/generate
   * The 200 body is an SSE stream of `siteGenerationEventSchema` frames
   * (`event: <type>`), written by the handler (same convention as
   * `chatGraphContract`). The file part is `SITE_FLYER_FIELD` and lives in
   * `req.file`, not in the body schema; exactly one of `description` and the
   * file part must be sent.
   */
  generateSiteContent: {
    method: 'POST',
    path: '/api/sites/generate',
    contentType: 'multipart/form-data',
    body: siteGenerateBodySchema,
    responses: {
      200: c.noBody(),
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      413: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Generate site content from a description or flyer (SSE)',
  },

  /**
   * GET /api/sites
   * The current user's live sites, most recently edited first.
   */
  listSites: {
    method: 'GET',
    path: '/api/sites',
    responses: {
      200: siteListResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: "List the current user's sites",
  },

  /**
   * GET /api/sites/by-handle/:handle
   * One of the current user's sites by its address, or by its id (the editor
   * falls back to the id when the address it opened with has changed).
   */
  getSiteByHandle: {
    method: 'GET',
    path: '/api/sites/by-handle/:handle',
    pathParams: z.object({ handle: z.string().min(1).max(64) }),
    responses: {
      200: siteByHandleResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: "Get one of the current user's sites",
  },

  /**
   * GET /api/sites/my-site
   * @deprecated since 2026-11-20 — use listSites / getSiteByHandle. Kept for web
   * tabs opened before the multi-site deploy; answers the most recently edited
   * site, or { site: null }. Remove after 2027-02-20.
   */
  getMySite: {
    method: 'GET',
    path: '/api/sites/my-site',
    responses: {
      200: mySiteResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: "Get the current user's site",
  },

  /**
   * POST /api/sites/create
   * Create a site. 400 covers invalid/reserved/taken subdomains, 409 an
   * account already at SITES_PER_ACCOUNT_MAX live sites.
   */
  createSite: {
    method: 'POST',
    path: '/api/sites/create',
    body: createSiteBodySchema,
    responses: {
      200: siteResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      409: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Create a new site',
  },

  /**
   * PUT /api/sites/:id
   * Partial update of allowed site fields.
   */
  updateSite: {
    method: 'PUT',
    path: '/api/sites/:id',
    pathParams: z.object({ id: z.string().guid() }),
    body: updateUserSiteBodySchema,
    responses: {
      200: siteResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Update a site',
  },

  /**
   * POST /api/sites/:id/publish
   * Publish (publish: true) or unpublish (publish: false) a site.
   */
  publishSite: {
    method: 'POST',
    path: '/api/sites/:id/publish',
    pathParams: z.object({ id: z.string().guid() }),
    body: publishSiteBodySchema,
    responses: {
      200: siteResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      422: sitePublishErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Publish or unpublish a site',
  },

  /**
   * POST /api/sites/:id/rename
   * Renames a site: the title goes into the draft (409 when someone changed the page fields
   * meanwhile) and the listed row follows. The public site changes on the next publish.
   */
  renameSite: {
    method: 'POST',
    path: '/api/sites/:id/rename',
    pathParams: z.object({ id: z.string().guid() }),
    body: renameSiteBodySchema,
    responses: {
      200: siteResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Rename a site',
  },

  /**
   * POST /api/sites/:id/duplicate
   * Copies a site as a new draft under `<address>-kopie` in the same project (admin). 409 when
   * the account or project is at its limit.
   */
  duplicateSite: {
    method: 'POST',
    path: '/api/sites/:id/duplicate',
    pathParams: z.object({ id: z.string().guid() }),
    body: z.object({}),
    responses: {
      200: siteResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Duplicate a site',
  },

  /**
   * POST /api/sites/:id/draft
   * Seeds the collaborative draft of a site from its row, if there is none yet.
   */
  prepareSiteDraft: {
    method: 'POST',
    path: '/api/sites/:id/draft',
    pathParams: z.object({ id: z.string().guid() }),
    body: z.object({}),
    responses: {
      200: z.object({ seeded: z.boolean() }),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Prepare the collaborative draft of a site',
  },

  /**
   * GET /api/sites/:id/draft-status
   * What the current draft says that the row cannot: a client outside the editor asks before it
   * offers „Veröffentlichen“ on a site that is already live.
   */
  getSiteDraftStatus: {
    method: 'GET',
    path: '/api/sites/:id/draft-status',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteDraftStatusSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Open changes and page count of the current draft',
  },

  /**
   * GET /api/sites/check-subdomain?subdomain=...
   * Availability check used while picking a subdomain.
   */
  checkSubdomain: {
    method: 'GET',
    path: '/api/sites/check-subdomain',
    query: z.object({ subdomain: z.string() }),
    responses: {
      200: checkSubdomainResponseSchema,
      500: sitesErrorSchema,
    },
    summary: 'Check subdomain availability',
  },

  /**
   * DELETE /api/sites/:id
   */
  deleteSite: {
    method: 'DELETE',
    path: '/api/sites/:id',
    pathParams: z.object({ id: z.string().guid() }),
    body: z.object({}),
    responses: {
      200: deleteSiteResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Delete a site',
  },

  /** GET /api/sites/:id/members — everyone with access and how they got it (admin). */
  listSiteMembers: {
    method: 'GET',
    path: '/api/sites/:id/members',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteMembersResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'List the people with access to a site',
  },

  /** PUT /api/sites/:id/members/:userId — set a role (admin). 409 last admin, 422 not eligible. */
  setSiteMemberRole: {
    method: 'PUT',
    path: '/api/sites/:id/members/:userId',
    pathParams: z.object({ id: z.string().guid(), userId: z.string().guid() }),
    body: setSiteMemberBodySchema,
    responses: {
      200: z.object({ success: z.boolean() }),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: siteMemberErrorSchema,
      422: siteMemberErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Set the role of a site member',
  },

  /** DELETE /api/sites/:id/members/:userId — admin, or anyone leaving the site themselves. */
  removeSiteMember: {
    method: 'DELETE',
    path: '/api/sites/:id/members/:userId',
    pathParams: z.object({ id: z.string().guid(), userId: z.string().guid() }),
    body: c.noBody(),
    responses: {
      204: c.noBody(),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: siteMemberErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Remove a member from a site',
  },

  /** GET /api/sites/:id/groups — projects a personal site is shared into (admin). */
  listSiteGroups: {
    method: 'GET',
    path: '/api/sites/:id/groups',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteGroupsResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: siteMemberErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'List the projects a site is shared into',
  },

  /** PUT /api/sites/:id/groups/:groupId — share into a project or change `write` (admin). */
  setSiteGroup: {
    method: 'PUT',
    path: '/api/sites/:id/groups/:groupId',
    pathParams: z.object({ id: z.string().guid(), groupId: z.string().guid() }),
    body: setSiteGroupBodySchema,
    responses: {
      200: z.object({ success: z.boolean() }),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: siteMemberErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Share a site with a project',
  },

  /** DELETE /api/sites/:id/groups/:groupId — take the site out of a project (admin). */
  removeSiteGroup: {
    method: 'DELETE',
    path: '/api/sites/:id/groups/:groupId',
    pathParams: z.object({ id: z.string().guid(), groupId: z.string().guid() }),
    body: c.noBody(),
    responses: {
      204: c.noBody(),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: siteMemberErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Stop sharing a site with a project',
  },
  /** Language versions of a Website, for its admins. Making one runs in the background. */
  getSiteLanguages: {
    method: 'GET',
    path: '/api/sites/:id/languages',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteLanguagesResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'List the language versions of a site',
  },

  updateSiteLanguages: {
    method: 'PATCH',
    path: '/api/sites/:id/languages',
    pathParams: z.object({ id: z.string().guid() }),
    body: updateSiteLanguagesBodySchema,
    responses: {
      200: siteLanguagesResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Switch language versions or the AI notice on or off',
  },

  makeSiteLanguage: {
    method: 'POST',
    path: '/api/sites/:id/languages/:language',
    pathParams: z.object({ id: z.string().guid(), language: siteVersionLanguageSchema }),
    body: z.object({}),
    responses: {
      202: siteLanguagesResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Create or refresh a language version',
  },

  deleteSiteLanguage: {
    method: 'DELETE',
    path: '/api/sites/:id/languages/:language',
    pathParams: z.object({ id: z.string().guid(), language: siteVersionLanguageSchema }),
    body: c.noBody(),
    responses: {
      200: siteLanguagesResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Remove a language version',
  },

  getSiteTranslationTexts: {
    method: 'GET',
    path: '/api/sites/:id/languages/:language/texts',
    pathParams: z.object({ id: z.string().guid(), language: siteLanguageSchema }),
    responses: {
      200: siteTranslationTextsResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Read the texts of a translation',
  },

  setSiteTranslationText: {
    method: 'PUT',
    path: '/api/sites/:id/languages/:language/texts',
    pathParams: z.object({ id: z.string().guid(), language: siteLanguageSchema }),
    body: setSiteTranslationTextBodySchema,
    responses: {
      200: siteTranslationTextsResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Correct one translated text',
  },

  getSiteEasyText: {
    method: 'GET',
    path: '/api/sites/:id/easy-language',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteEasyTextResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Read the easy-language page',
  },

  setSiteEasyText: {
    method: 'PUT',
    path: '/api/sites/:id/easy-language',
    pathParams: z.object({ id: z.string().guid() }),
    body: setSiteEasyTextBodySchema,
    responses: {
      200: siteEasyTextResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Save or publish the easy-language page',
  },

  /** GET /api/sites/:id/domain — the site's own domain and the DNS records it needs (admin). */
  getSiteDomain: {
    method: 'GET',
    path: '/api/sites/:id/domain',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteDomainResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Get the own domain of a site',
  },

  /**
   * PUT /api/sites/:id/domain — connect a domain (or replace the connected one) and check its DNS
   * right away. 400 invalid or own domain, 409 connected to another site, 503 feature off.
   */
  setSiteDomain: {
    method: 'PUT',
    path: '/api/sites/:id/domain',
    pathParams: z.object({ id: z.string().guid() }),
    body: setSiteDomainBodySchema,
    responses: {
      200: siteDomainResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Connect an own domain to a site',
  },

  /** POST /api/sites/:id/domain/check — check the DNS records now (admin). */
  checkSiteDomain: {
    method: 'POST',
    path: '/api/sites/:id/domain/check',
    pathParams: z.object({ id: z.string().guid() }),
    body: z.object({}),
    responses: {
      200: siteDomainResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Check the DNS of the own domain of a site',
  },

  /** DELETE /api/sites/:id/domain — disconnect the domain (admin). */
  removeSiteDomain: {
    method: 'DELETE',
    path: '/api/sites/:id/domain',
    pathParams: z.object({ id: z.string().guid() }),
    body: c.noBody(),
    responses: {
      204: c.noBody(),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Disconnect the own domain of a site',
  },

  /** GET /api/sites/:id/chatbot — the site's Chatbot, its problem and the last seven days (admin). */
  getSiteChatbot: {
    method: 'GET',
    path: '/api/sites/:id/chatbot',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteChatbotResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Get the Chatbot of a site',
  },

  /**
   * PUT /api/sites/:id/chatbot — create or replace the Chatbot. The caller becomes the person
   * whose notebooks it reads and who pays; 400 when a notebook is not the caller's own.
   */
  setSiteChatbot: {
    method: 'PUT',
    path: '/api/sites/:id/chatbot',
    pathParams: z.object({ id: z.string().guid() }),
    body: siteChatbotSettingsSchema,
    responses: {
      200: siteChatbotResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Set up the Chatbot of a site',
  },

  /** DELETE /api/sites/:id/chatbot — remove the Chatbot and its counts (admin). */
  removeSiteChatbot: {
    method: 'DELETE',
    path: '/api/sites/:id/chatbot',
    pathParams: z.object({ id: z.string().guid() }),
    body: c.noBody(),
    responses: {
      204: c.noBody(),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Remove the Chatbot of a site',
  },

  /**
   * GET /api/sites/:id/domain/purchase — whether this site may buy a domain, and its latest order
   * (admin of the site).
   */
  getSiteDomainPurchase: {
    method: 'GET',
    path: '/api/sites/:id/domain/purchase',
    pathParams: z.object({ id: z.string().guid() }),
    responses: {
      200: siteDomainPurchaseResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Get the domain purchase state of a site',
  },

  /**
   * POST /api/sites/:id/domain/offers — free names and prices for a label (`anna-mueller`).
   * 400 invalid label, 503 purchase off or registrar unreachable.
   */
  searchSiteDomainOffers: {
    method: 'POST',
    path: '/api/sites/:id/domain/offers',
    pathParams: z.object({ id: z.string().guid() }),
    body: searchSiteDomainOffersBodySchema,
    responses: {
      200: siteDomainOffersResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Search domains to buy for a site',
  },

  /**
   * POST /api/sites/:id/domain/order — order a domain; answers the Mollie checkout to send the
   * person to. 400 invalid, 409 taken / open order / site has a domain, 503 off or unreachable.
   */
  orderSiteDomain: {
    method: 'POST',
    path: '/api/sites/:id/domain/order',
    pathParams: z.object({ id: z.string().guid() }),
    body: orderSiteDomainBodySchema,
    responses: {
      200: orderSiteDomainResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Order a domain for a site',
  },

  /**
   * POST /api/sites/:id/domain/renew — pay the due renewal of the bought domain; answers the
   * Mollie checkout. 409 nothing due (or too late), 503 off or unreachable.
   */
  renewSiteDomain: {
    method: 'POST',
    path: '/api/sites/:id/domain/renew',
    pathParams: z.object({ id: z.string().guid() }),
    body: z.object({}),
    responses: {
      200: siteDomainCheckoutResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Pay the renewal of a bought site domain',
  },

  /**
   * POST /api/sites/:id/domain/auth-code — the code to move the bought domain to another
   * provider (AuthInfo). Billing goes on until the move is done. 409 no bought domain.
   */
  getSiteDomainAuthCode: {
    method: 'POST',
    path: '/api/sites/:id/domain/auth-code',
    pathParams: z.object({ id: z.string().guid() }),
    body: z.object({}),
    responses: {
      200: siteDomainAuthCodeResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Get the transfer code of a bought site domain',
  },

  /**
   * POST /api/sites/:id/ai-undo
   * Takes back one AI step (every ops call written under `undoKey`). Changes
   * others made since stay. 410 once the step is gone (taken back already or
   * older than a day).
   */
  undoAiEdit: {
    method: 'POST',
    path: '/api/sites/:id/ai-undo',
    pathParams: z.object({ id: z.string().guid() }),
    body: siteUndoBodySchema,
    responses: {
      200: z.object({ ok: z.literal(true) }),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      410: sitesErrorSchema,
      503: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Take back one AI step on the draft of a site',
  },

  /**
   * POST /api/sites/:id/chat-thread
   * The chat thread of the editor sidebar: one per person and site, created on
   * first use (editor role).
   */
  getSiteChatThread: {
    method: 'POST',
    path: '/api/sites/:id/chat-thread',
    pathParams: z.object({ id: z.string().guid() }),
    body: z.object({}),
    responses: {
      200: z.object({ threadId: z.string().uuid() }),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Get or create the sidebar chat thread of a site',
  },
});
