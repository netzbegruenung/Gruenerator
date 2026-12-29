/**
 * ts-rest contract for the blog of a Website: articles and their categories and tags.
 * Authorized by the caller's role on the site, like `sitesContract` (routes.ts applies requireAuth
 * for /api/sites). Reading needs `viewer`, writing `editor`, publishing and deleting `admin`.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  createSitePostBodySchema,
  createSiteTermBodySchema,
  publishSitePostBodySchema,
  siteBlogErrorSchema,
  sitePostListQuerySchema,
  sitePostListResponseSchema,
  sitePostOfDocumentResponseSchema,
  sitePostPreviewSchema,
  sitePostResponseSchema,
  siteTermListResponseSchema,
  siteTermSchema,
  updateSitePostBodySchema,
  updateSiteTermBodySchema,
} from '../schemas/siteBlog.js';

const c = initContract();

const siteParams = z.object({ id: z.string().guid() });
const postParams = siteParams.extend({ postId: z.string().guid() });
const termParams = siteParams.extend({ termId: z.string().guid() });

const errors = {
  401: siteBlogErrorSchema,
  403: siteBlogErrorSchema,
  404: siteBlogErrorSchema,
  500: siteBlogErrorSchema,
};
/** A write with a stale `rev` (`SITE_POST_CHANGED`) or a taken address. */
const writeErrors = { ...errors, 400: siteBlogErrorSchema, 409: siteBlogErrorSchema };
/** The article's document cannot be read right now. */
const unavailable = { 503: siteBlogErrorSchema };

export const siteBlogContract = c.router({
  listSitePosts: {
    method: 'GET',
    path: '/api/sites/:id/posts',
    pathParams: siteParams,
    query: sitePostListQuerySchema,
    responses: { 200: sitePostListResponseSchema, ...errors },
    summary: 'List the articles of a site',
  },
  getPostOfDocument: {
    method: 'GET',
    path: '/api/sites/by-document/:documentId',
    pathParams: z.object({ documentId: z.string().guid() }),
    responses: {
      200: sitePostOfDocumentResponseSchema,
      401: siteBlogErrorSchema,
      500: siteBlogErrorSchema,
    },
    summary: 'The article a document belongs to, if the caller may see it',
  },
  getSitePost: {
    method: 'GET',
    path: '/api/sites/:id/posts/:postId',
    pathParams: postParams,
    responses: { 200: sitePostResponseSchema, ...errors, ...unavailable },
    summary: 'Read one article',
  },
  previewSitePost: {
    method: 'GET',
    path: '/api/sites/:id/posts/:postId/preview',
    pathParams: postParams,
    responses: {
      200: sitePostPreviewSchema,
      ...errors,
      ...unavailable,
      /** An article from before articles had a document. */
      422: siteBlogErrorSchema,
    },
    summary: 'The article as publishing it now would put it online',
  },
  createSitePost: {
    method: 'POST',
    path: '/api/sites/:id/posts',
    pathParams: siteParams,
    body: createSitePostBodySchema,
    responses: { 201: sitePostResponseSchema, ...writeErrors, ...unavailable },
    summary: 'Create an article draft',
  },
  updateSitePost: {
    method: 'PUT',
    path: '/api/sites/:id/posts/:postId',
    pathParams: postParams,
    body: updateSitePostBodySchema,
    responses: { 200: sitePostResponseSchema, ...writeErrors, ...unavailable },
    summary: 'Change the working copy of an article',
  },
  publishSitePost: {
    method: 'POST',
    path: '/api/sites/:id/posts/:postId/publish',
    pathParams: postParams,
    body: publishSitePostBodySchema,
    responses: {
      200: sitePostResponseSchema,
      ...writeErrors,
      ...unavailable,
      422: siteBlogErrorSchema,
    },
    summary: 'Publish or unpublish an article',
  },
  deleteSitePost: {
    method: 'DELETE',
    path: '/api/sites/:id/posts/:postId',
    pathParams: postParams,
    body: z.object({}),
    responses: { 204: c.noBody(), ...errors },
    summary: 'Move an article to the trash',
  },
  listSiteTerms: {
    method: 'GET',
    path: '/api/sites/:id/terms',
    pathParams: siteParams,
    responses: { 200: siteTermListResponseSchema, ...errors },
    summary: 'List the categories and tags of a site',
  },
  createSiteTerm: {
    method: 'POST',
    path: '/api/sites/:id/terms',
    pathParams: siteParams,
    body: createSiteTermBodySchema,
    responses: { 201: siteTermSchema, ...writeErrors },
    summary: 'Create a category or tag',
  },
  updateSiteTerm: {
    method: 'PUT',
    path: '/api/sites/:id/terms/:termId',
    pathParams: termParams,
    body: updateSiteTermBodySchema,
    responses: { 200: siteTermSchema, ...writeErrors },
    summary: 'Rename a category or tag',
  },
  deleteSiteTerm: {
    method: 'DELETE',
    path: '/api/sites/:id/terms/:termId',
    pathParams: termParams,
    body: z.object({}),
    responses: { 204: c.noBody(), ...errors },
    summary: 'Delete a category or tag (articles keep their text)',
  },
});
