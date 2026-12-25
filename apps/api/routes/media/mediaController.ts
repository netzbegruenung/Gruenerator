import { UPLOAD_SOURCES } from '@gruenerator/shared/media-library/constants';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import multer, { type FileFilterCallback } from 'multer';
import { z } from 'zod';

import { validateBody, type TypedRequest } from '../../middleware/validateBody.js';
import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { getSharedMediaService } from '../../services/sharedMediaService.js';
import { STUDIO_ASSET_SHARE_DELETE_MESSAGE } from '../../services/studioAssets/studioAssetShare.js';
import { buildMediaEditorSeed } from '../../services/subtitler/editorSeed.js';

import { transformMediaItem } from './mediaItemTransform.js';

import type { AllowedMimeType } from '../../types/media.js';

interface MediaListQuery {
  type?: 'image' | 'video' | 'audio' | 'all';
  search?: string;
  limit?: string;
  offset?: string;
  sort?: 'newest' | 'oldest';
}

interface MediaSearchQuery {
  q?: string;
  type?: 'image' | 'video' | 'audio' | 'all';
  limit?: string;
}

const mediaUploadSchema = z.object({
  title: z.string().nullish(),
  altText: z.string().nullish(),
  // Allowed provenance values are the single source of truth in
  // @gruenerator/shared/media-library/constants (UPLOAD_SOURCES). Omitting an
  // in-app source here 400s the upload, which silently drops e.g. a minted
  // canvas's chosen background image.
  uploadSource: z.enum(UPLOAD_SOURCES).nullish(),
});

const mediaUpdateSchema = z.object({
  title: z.string().nullish(),
  altText: z.string().nullish(),
});

type MediaUploadBody = z.infer<typeof mediaUploadSchema>;
type MediaUpdateBody = z.infer<typeof mediaUpdateSchema>;

const router: Router = express.Router();

const ALLOWED_MIME_TYPES: AllowedMimeType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
];

const MAX_MULTIPART_MB = 50;

const upload = multer({
  defParamCharset: 'utf8',
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_MULTIPART_MB * 1024 * 1024,
  },
  fileFilter: (_req: Request, file: Express.Multer.File, cb: FileFilterCallback): void => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype as AllowedMimeType)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type'));
    }
  },
});

/** Not the global multer handler: its text would name another route's limit (#5863). */
function receiveFile(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        success: false,
        error: `Die Datei ist zu groß. Dieser Upload nimmt höchstens ${MAX_MULTIPART_MB} MB; größere Videos und Audio werden in Teilen hochgeladen (/api/uploads, danach /api/media/import-upload).`,
      });
      return;
    }
    if (err) {
      next(err);
      return;
    }
    next();
  });
}

/**
 * GET /api/media
 * List user's media library with optional filters
 * Query params: type, search, limit, offset, sort
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const query = req.query as MediaListQuery;
    const { type, search, limit, offset, sort } = query;

    const filters = {
      type: type || 'all',
      search: search || null,
      limit: Math.min(parseInt(limit || '50') || 50, 100),
      offset: parseInt(offset || '0') || 0,
      sort: sort === 'oldest' ? ('oldest' as const) : ('newest' as const),
    };

    const mediaService = getSharedMediaService();
    const result = await mediaService.getMediaLibrary(userId, filters);

    res.json({
      success: true,
      data: result.items.map(transformMediaItem),
      pagination: {
        total: result.total,
        limit: result.limit,
        offset: result.offset,
        hasMore: result.offset + result.items.length < result.total,
      },
    });
  } catch (error) {
    console.error('[MediaController] GET /media error:', error);
    res.status(500).json({ error: 'Failed to fetch media library' });
  }
});

/**
 * GET /api/media/search
 * Search media by title or alt text
 * Note: This route must be defined BEFORE /:id to prevent conflicts
 */
router.get('/search', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const query = req.query as MediaSearchQuery;
    const { q, type, limit } = query;

    if (!q || q.trim().length < 2) {
      res.status(400).json({ error: 'Search query must be at least 2 characters' });
      return;
    }

    const mediaService = getSharedMediaService();
    const result = await mediaService.getMediaLibrary(userId, {
      type: type || 'all',
      search: q.trim(),
      limit: Math.min(parseInt(limit || '20') || 20, 50),
      offset: 0,
      sort: 'newest',
    });

    res.json({
      success: true,
      data: result.items.map((item) => ({
        id: item.id,
        shareToken: item.share_token,
        mediaType: item.media_type,
        title: item.title,
        thumbnailUrl: item.thumbnail_path ? `/api/share/${item.share_token}/preview` : null,
        altText: item.alt_text,
        createdAt: item.created_at,
      })),
      total: result.total,
    });
  } catch (error) {
    console.error('[MediaController] GET /media/search error:', error);
    res.status(500).json({ error: 'Failed to search media' });
  }
});

/**
 * GET /api/media/:id
 * Get single media item by ID
 */
router.get('/:id', async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { id } = req.params;
    const mediaService = getSharedMediaService();
    const item = await mediaService.getMediaById(userId, id);

    if (!item) {
      res.status(404).json({ error: 'Media not found' });
      return;
    }

    res.json({
      success: true,
      data: {
        ...transformMediaItem(item),
        mediaUrl: `/api/share/${item.share_token}/download`,
      },
    });
  } catch (error) {
    console.error('[MediaController] GET /media/:id error:', error);
    res.status(500).json({ error: 'Failed to fetch media item' });
  }
});

/**
 * POST /api/media/:id/editor-seed
 * A Mediathek video for the video editor (`?mediathek=<id>`), in the shape of
 * a Reel's seed (`subtitlerEditorSeedSchema`, no words). POST like the Reel's:
 * the editor asks once, for an empty project.
 */
router.post(
  '/:id/editor-seed',
  async (req: Request<{ id: string }>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const item = await getSharedMediaService().getMediaById(userId, req.params.id);
      if (!item || item.media_type !== 'video') {
        res.status(404).json({ error: 'Video nicht gefunden' });
        return;
      }
      if (item.status !== 'ready') {
        res.status(409).json({ error: 'Das Video wird noch verarbeitet.' });
        return;
      }
      res.json(buildMediaEditorSeed(item, extractLocaleFromRequest(req)));
    } catch (error) {
      console.error('[MediaController] POST /media/:id/editor-seed error:', error);
      res.status(500).json({ error: 'Das Video konnte nicht für den Editor vorbereitet werden' });
    }
  }
);

/**
 * POST /api/media/upload
 * Upload new media file
 */
router.post(
  '/upload',
  receiveFile,
  validateBody(mediaUploadSchema),
  async (req: TypedRequest<MediaUploadBody>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No file provided' });
        return;
      }

      const { title, altText, uploadSource } = req.body;

      const mediaService = getSharedMediaService();
      const result = await mediaService.uploadMediaFile(userId, {
        fileBuffer: req.file.buffer,
        originalFilename: req.file.originalname,
        mimeType: req.file.mimetype,
        title: title || null,
        altText: altText || null,
        uploadSource: uploadSource || 'upload',
      });

      res.status(201).json({
        success: true,
        data: {
          id: result.id,
          shareToken: result.shareToken,
          shareUrl: result.shareUrl,
          mediaType: result.mediaType,
          createdAt: result.createdAt,
        },
      });
    } catch (error) {
      console.error('[MediaController] POST /media/upload error:', error);
      res.status(500).json({ error: (error as Error).message || 'Failed to upload media' });
    }
  }
);

/**
 * PUT /api/media/:id
 * Update media metadata (title, alt text)
 */
router.put(
  '/:id',
  validateBody(mediaUpdateSchema),
  async (req: TypedRequest<MediaUpdateBody, { id: string }>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const { id } = req.params;
      const { title, altText } = req.body;

      if (title === undefined && altText === undefined) {
        res.status(400).json({ error: 'No fields to update' });
        return;
      }

      const mediaService = getSharedMediaService();
      const result = await mediaService.updateMediaMetadata(userId, id, {
        title: title ?? undefined,
        altText: altText ?? undefined,
      });

      res.json({
        success: true,
        data: {
          id: result.id,
          shareToken: result.share_token,
          title: result.title,
          altText: result.alt_text,
        },
      });
    } catch (error) {
      console.error('[MediaController] PUT /media/:id error:', error);
      if ((error as Error).message.includes('not found')) {
        res.status(404).json({ error: 'Media not found' });
        return;
      }
      res.status(500).json({ error: 'Failed to update media' });
    }
  }
);

/**
 * DELETE /api/media/:id
 * Move a media item to the Papierkorb
 */
router.delete('/:id', async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { id } = req.params;

    const mediaService = getSharedMediaService();
    const item = await mediaService.getMediaById(userId, id);

    if (!item) {
      res.status(404).json({ error: 'Media not found' });
      return;
    }

    const trashed = await mediaService.trashShare(userId, item.share_token);
    if (trashed === 'studio_asset') {
      res.status(409).json({ error: STUDIO_ASSET_SHARE_DELETE_MESSAGE });
      return;
    }
    if (trashed !== 'ok') {
      res.status(404).json({ error: 'Media not found' });
      return;
    }

    res.json({
      success: true,
      message: 'Media deleted successfully',
    });
  } catch (error) {
    console.error('[MediaController] DELETE /media/:id error:', error);
    res.status(500).json({ error: 'Failed to delete media' });
  }
});

export default router;
