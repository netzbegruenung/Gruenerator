/**
 * ts-rest contract router for /api/unsplash
 *
 * Covers:
 *   GET  /api/unsplash/search          — search photos
 *   POST /api/unsplash/track-download  — track a download (API compliance)
 *   POST /api/unsplash/photos/:id/use  — a photo picked for a website (credit + download)
 *   POST /api/unsplash/credits         — recorded credits of photos on websites
 *
 * Authentication: requireAuth sits on the /api/unsplash prefix in routes.ts,
 * mounted BEFORE this call — createExpressEndpoints registers handlers directly
 * on `app`, so a guard added after it would never run for these routes.
 */

import { unsplashContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  getUnsplashService,
  UnsplashApiError,
  UnsplashRateLimitError,
} from '../../services/unsplash/UnsplashApiService.js';
import { pickUnsplashPhoto, unsplashCredits } from '../../services/unsplash/unsplashPhotos.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('unsplashContract');

const s = initServer();

export const unsplashContractRouter = s.router(unsplashContract, {
  searchPhotos: async (args) => {
    try {
      const queryStr = args.query.query;
      const pageStr = args.query.page ?? null;
      const perPageStr = args.query.per_page ?? null;

      if (!queryStr || queryStr.trim().length === 0) {
        return {
          status: 400 as const,
          body: {
            error: 'Missing or invalid query parameter',
            message: 'Query parameter is required and must be a non-empty string',
          },
        };
      }

      const pageNum = pageStr ? parseInt(pageStr, 10) : 1;
      const perPage = perPageStr ? parseInt(perPageStr, 10) : 20;

      if (isNaN(pageNum) || pageNum < 1) {
        return {
          status: 400 as const,
          body: { error: 'Invalid page parameter', message: 'Page must be a positive integer' },
        };
      }

      if (isNaN(perPage) || perPage < 1 || perPage > 30) {
        return {
          status: 400 as const,
          body: {
            error: 'Invalid per_page parameter',
            message: 'per_page must be between 1 and 30',
          },
        };
      }

      const service = getUnsplashService();
      const result = await service.searchPhotos(queryStr.trim(), pageNum, perPage);
      return { status: 200 as const, body: result };
    } catch (error) {
      log.error('[unsplashContract.searchPhotos] Error:', error);

      if (error instanceof UnsplashRateLimitError) {
        return {
          status: 429 as const,
          body: {
            error: 'Rate limit exceeded',
            message: 'Das Unsplash-Kontingent ist für diese Stunde aufgebraucht.',
            retryAfter: error.retryAfter,
          },
        };
      }

      if (error instanceof UnsplashApiError) {
        // UnsplashApiError has a statusCode — fall through to 500 to avoid
        // dynamic status codes which ts-rest requires to be declared.
        return {
          status: 500 as const,
          body: {
            error: 'Unsplash API error',
            message: (error as Error).message,
          },
        };
      }

      return {
        status: 500 as const,
        body: {
          error: 'Internal server error',
          message: 'Failed to search Unsplash photos',
        },
      };
    }
  },

  trackDownload: async (args) => {
    try {
      const { downloadLocation } = args.body;
      const service = getUnsplashService();
      await service.trackDownload(downloadLocation);
      return { status: 200 as const, body: { success: true } };
    } catch (error) {
      log.error('[unsplashContract.trackDownload] Error:', error);
      // Intentionally non-blocking — return 200 even on failure
      return {
        status: 200 as const,
        body: {
          success: false,
          warning: 'Download tracking failed but request succeeded',
        },
      };
    }
  },

  usePhoto: async ({ params }) => {
    try {
      const picked = await pickUnsplashPhoto(params.photoId);
      if (!picked) {
        return {
          status: 404 as const,
          body: { error: 'Not usable', message: 'Dieses Foto lässt sich nicht einbinden.' },
        };
      }
      return { status: 200 as const, body: picked };
    } catch (error) {
      if (error instanceof UnsplashRateLimitError) {
        return {
          status: 429 as const,
          body: {
            error: 'Rate limit exceeded',
            message: 'Das Unsplash-Kontingent ist für diese Stunde aufgebraucht.',
            retryAfter: error.retryAfter,
          },
        };
      }
      if (error instanceof UnsplashApiError && error.statusCode === 404) {
        return {
          status: 404 as const,
          body: { error: 'Not found', message: 'Dieses Foto gibt es bei Unsplash nicht mehr.' },
        };
      }
      log.error('[unsplashContract.usePhoto] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Internal server error', message: 'Das Foto ließ sich nicht übernehmen.' },
      };
    }
  },

  getCredits: async ({ body }) => ({
    status: 200 as const,
    body: { credits: await unsplashCredits(body.urls) },
  }),
});

/**
 * Mount the Unsplash contract router onto an Express app.
 */
export function mountUnsplashContractRouter(app: Application): void {
  createExpressEndpoints(unsplashContract, unsplashContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'unsplashContract'),
  });
}
