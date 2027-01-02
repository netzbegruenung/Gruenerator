/**
 * Template routes index
 * Combines and re-exports all template-related routers
 *
 * NOTE: the former userTemplatesRouter and adminTemplatesRouter have been
 * replaced by the ts-rest userTemplatesContractRouter and
 * adminVorlagenContractRouter (mounted in routes.ts before authRouter).
 */

import express, { type Router } from 'express';

import templateGalleryRouter from './templateGallery.js';

const router: Router = express.Router();

// Mount all template routers
router.use(templateGalleryRouter);

export default router;

// Also export individual routers for flexibility
export { templateGalleryRouter };
