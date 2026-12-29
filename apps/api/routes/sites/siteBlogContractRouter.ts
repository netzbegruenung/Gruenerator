/**
 * ts-rest router for the blog of a Website (`siteBlogContract`): articles, categories and tags.
 * The services decide rights and conflicts (`services/sites/blog/`); this maps their outcome to
 * HTTP. routes.ts applies requireAuth for /api/sites before this router is mounted.
 */
import { siteBlogContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { type BlogFailure } from '../../services/sites/blog/blogResult.js';
import { ownedArticleOfDocument, postOfDocument } from '../../services/sites/blog/postDocument.js';
import {
  createSitePost,
  getSitePost,
  listSitePosts,
  previewSitePost,
  publishSitePost,
  trashSitePost,
  updateSitePost,
} from '../../services/sites/blog/postService.js';
import {
  createSiteTerm,
  deleteSiteTerm,
  listSiteTerms,
  renameSiteTerm,
} from '../../services/sites/blog/termService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import type { Application, Request } from 'express';

const log = createLogger('siteBlogRouter');
const s = initServer();

const UNAUTHENTICATED = { status: 401 as const, body: { error: 'Nicht angemeldet' } };
const SERVER_ERROR = { status: 500 as const, body: { error: 'Fehler beim Blog' } };

const userIdOf = (req: Request): string | null =>
  (req.user as { id?: string } | undefined)?.id ?? null;

function failure(result: BlogFailure) {
  switch (result.reason) {
    case 'not_found':
      return { status: 404 as const, body: { error: result.message } };
    case 'forbidden':
      return { status: 403 as const, body: { error: result.message } };
    case 'unavailable':
      return { status: 503 as const, body: { error: result.message } };
    case 'conflict':
      return {
        status: 409 as const,
        body: { error: result.message, ...(result.code ? { code: result.code } : {}) },
      };
    case 'invalid':
      return {
        status: 400 as const,
        body: { error: result.message, ...(result.issues ? { issues: result.issues } : {}) },
      };
  }
}

/** A refused publish or preview is about the article's content, not the request. */
function contentFailure(result: BlogFailure) {
  if (result.reason !== 'invalid') return failure(result);
  return {
    status: 422 as const,
    body: { error: result.message, ...(result.issues ? { issues: result.issues } : {}) },
  };
}

/** Runs a handler with the caller's id; an unexpected error is logged and answers 500. */
function withUser<A extends { req: Request }, R>(
  name: string,
  handler: (args: A, userId: string) => Promise<R>
) {
  return async (args: A) => {
    const userId = userIdOf(args.req);
    if (!userId) return UNAUTHENTICATED;
    try {
      return await handler(args, userId);
    } catch (error) {
      log.error(`${name} failed:`, error);
      return SERVER_ERROR;
    }
  };
}

const router = s.router(siteBlogContract, {
  listSitePosts: withUser('listSitePosts', async ({ params, query }, userId) => {
    const result = await listSitePosts(userId, params.id, query);
    return result.ok ? { status: 200 as const, body: result.value } : failure(result);
  }),
  getPostOfDocument: withUser('getPostOfDocument', async ({ params }, userId) => {
    const post = await postOfDocument(userId, params.documentId);
    const ownedArticle = post ? null : await ownedArticleOfDocument(userId, params.documentId);
    return { status: 200 as const, body: { post, ownedArticle } };
  }),
  getSitePost: withUser('getSitePost', async ({ params }, userId) => {
    const result = await getSitePost(userId, params.id, params.postId);
    return result.ok ? { status: 200 as const, body: { post: result.value } } : failure(result);
  }),
  previewSitePost: withUser('previewSitePost', async ({ params, res }, userId) => {
    // Shows the unpublished text.
    res.setHeader('Cache-Control', 'private, no-store');
    const result = await previewSitePost(userId, params.id, params.postId);
    return result.ok ? { status: 200 as const, body: result.value } : contentFailure(result);
  }),
  createSitePost: withUser('createSitePost', async ({ params, body }, userId) => {
    const result = await createSitePost(userId, params.id, body);
    return result.ok ? { status: 201 as const, body: { post: result.value } } : failure(result);
  }),
  updateSitePost: withUser('updateSitePost', async ({ params, body }, userId) => {
    const result = await updateSitePost(userId, params.id, params.postId, body);
    return result.ok ? { status: 200 as const, body: { post: result.value } } : failure(result);
  }),
  publishSitePost: withUser('publishSitePost', async ({ params, body }, userId) => {
    const result = await publishSitePost(userId, params.id, params.postId, body);
    return result.ok
      ? { status: 200 as const, body: { post: result.value } }
      : contentFailure(result);
  }),
  deleteSitePost: withUser('deleteSitePost', async ({ params }, userId) => {
    const result = await trashSitePost(userId, params.id, params.postId);
    if (result.ok) return { status: 204 as const, body: undefined };
    if (result.reason === 'not_found' || result.reason === 'forbidden') return failure(result);
    return SERVER_ERROR;
  }),
  listSiteTerms: withUser('listSiteTerms', async ({ params }, userId) => {
    const result = await listSiteTerms(userId, params.id);
    return result.ok ? { status: 200 as const, body: { terms: result.value } } : failure(result);
  }),
  createSiteTerm: withUser('createSiteTerm', async ({ params, body }, userId) => {
    const result = await createSiteTerm(userId, params.id, body.kind, body.name);
    return result.ok ? { status: 201 as const, body: result.value } : failure(result);
  }),
  updateSiteTerm: withUser('updateSiteTerm', async ({ params, body }, userId) => {
    const result = await renameSiteTerm(userId, params.id, params.termId, body.name);
    return result.ok ? { status: 200 as const, body: result.value } : failure(result);
  }),
  deleteSiteTerm: withUser('deleteSiteTerm', async ({ params }, userId) => {
    const result = await deleteSiteTerm(userId, params.id, params.termId);
    if (result.ok) return { status: 204 as const, body: undefined };
    if (result.reason === 'not_found' || result.reason === 'forbidden') return failure(result);
    return SERVER_ERROR;
  }),
});

export function mountSiteBlogContractRouter(app: Application): void {
  createExpressEndpoints(siteBlogContract, router, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'siteBlogContract'),
  });
}
