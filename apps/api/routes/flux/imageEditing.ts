import fs from 'fs';
import path from 'path';

import { IMAGE_MODEL_BY_ID } from '@gruenerator/shared/models';
import express, { type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';

import { uploadsPath } from '../../config/uploadsRoot.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requireAiConsent } from '../../middleware/requireAiConsent.js';
import { validateBody, type TypedRequest } from '../../middleware/validateBody.js';
import {
  FluxImageService,
  buildUniversalPrompt,
  resolveImageEditModel,
} from '../../services/flux/index.js';
import {
  getTreeBudget,
  toTreeBudgetStatusDto,
  treeBudgetSpentMessage,
  treeCostForImage,
  TreeBudgetUnavailableError,
} from '../../services/trees/index.js';
import { getImageModelForUser } from '../../services/user/imageModelPreference.js';
import { createLogger } from '../../utils/logger.js';
import { applyKiLabel } from '../sharepic/sharepic_canvas/imagine_label_canvas.js';

const log = createLogger('imageEditing');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), defParamCharset: 'utf8' });

// ============================================================================
// Type Definitions
// ============================================================================

type ImageEditType = 'green-edit' | 'ally-maker' | 'universal';

const promptRequestSchema = z.object({
  text: z.string().nullish(),
  instruction: z.string().nullish(),
  precision: z.union([z.boolean(), z.string()]).nullish(),
  type: z.enum(['green-edit', 'ally-maker', 'universal']).nullish(),
});

type PromptRequestBody = z.infer<typeof promptRequestSchema>;

interface PromptConstraints {
  preserve?: string[];
  match?: string[];
  maintain?: string[];
  requirements?: string[];
}

interface PromptStructure {
  scene?: string;
  edit: string;
  add?: string[];
  style: string;
  constraints: PromptConstraints;
  quality: string;
}

interface StoredImageResult {
  filePath: string;
  relativePath: string;
  filename: string;
  size: number;
  base64: string;
}

interface FluxGenerationResult {
  request: {
    id: string;
    polling_url: string;
  };
  result: {
    status: string;
    result: {
      sample: string;
    };
  };
  stored: StoredImageResult;
}

// ============================================================================
// Prompt Building Functions
// ============================================================================

export function buildGreenEditPrompt(userText: string, isPrecision = false): string {
  const trimmed = (userText || '').toString().trim();
  const hasUserInput = trimmed.length > 0;
  const lowerInput = trimmed.toLowerCase();

  const editDescription = hasUserInput
    ? `Apply green urban transformation: ${trimmed}`
    : 'Transform into an ecological, green, pleasant urban space';

  if (isPrecision && hasUserInput) {
    const promptStructure: PromptStructure = {
      scene: 'Street-level urban photograph',
      edit: editDescription,
      style: 'Photorealistic, matching original lighting and perspective',
      constraints: {
        preserve: [
          'architecture',
          'facades',
          'street layout',
          'camera angle',
          'people',
          'vehicles',
          'signage',
        ],
        match: ['textures', 'materials', 'shadows', 'light direction'],
      },
      quality: 'Ultra-realistic edit, true-to-scale integration, no artifacts',
    };
    return JSON.stringify(promptStructure, null, 2);
  }

  const greenElements: string[] = [];
  if (
    !hasUserInput ||
    lowerInput.includes('baum') ||
    lowerInput.includes('bäume') ||
    lowerInput.includes('tree')
  ) {
    greenElements.push('Native street trees in permeable strips, 6-10m spacing');
  }
  if (
    !hasUserInput ||
    lowerInput.includes('pflanz') ||
    lowerInput.includes('blume') ||
    lowerInput.includes('grün') ||
    lowerInput.includes('plant') ||
    lowerInput.includes('flower')
  ) {
    greenElements.push('Native perennials, pollinator-friendly flowers');
  }
  if (
    !hasUserInput ||
    lowerInput.includes('fahrrad') ||
    lowerInput.includes('bike') ||
    lowerInput.includes('rad') ||
    lowerInput.includes('cycle')
  ) {
    greenElements.push('Protected bike lanes with green paint, 1.6-2.0m width');
  }
  if (
    !hasUserInput ||
    lowerInput.includes('gehweg') ||
    lowerInput.includes('fußgänger') ||
    lowerInput.includes('pedestrian') ||
    lowerInput.includes('sidewalk')
  ) {
    greenElements.push('Wider sidewalks, raised crosswalks');
  }
  if (
    !hasUserInput ||
    lowerInput.includes('bank') ||
    lowerInput.includes('sitz') ||
    lowerInput.includes('bench') ||
    lowerInput.includes('seat')
  ) {
    greenElements.push('Comfortable benches with backrests near shade');
  }
  if (
    !hasUserInput ||
    lowerInput.includes('straßenbahn') ||
    lowerInput.includes('tram') ||
    lowerInput.includes('bahn')
  ) {
    greenElements.push('Modern tram line with grass tracks');
  }
  if (
    !hasUserInput ||
    lowerInput.includes('bus') ||
    lowerInput.includes('haltestelle') ||
    lowerInput.includes('stop')
  ) {
    greenElements.push('Modern bus stop with green roof shelter');
  }

  const promptStructure: PromptStructure = {
    scene: 'Street-level urban photograph',
    edit: editDescription,
    add: greenElements,
    style: 'Photorealistic urban planning visualization',
    constraints: {
      preserve: [
        'original architecture',
        'facades',
        'skyline',
        'street layout',
        'camera angle',
        'lighting',
      ],
      maintain: ['existing people', 'vehicles', 'storefronts', 'signage text'],
    },
    quality: 'Photorealistic, true-to-scale, no artifacts or fantasy elements',
  };

  return JSON.stringify(promptStructure, null, 2);
}

export function buildAllyMakerPrompt(placementText: string, _isPrecision = false): string {
  const trimmed = (placementText || '').toString().trim();
  const hasPlacement = trimmed.length > 0;

  const editDescription = hasPlacement
    ? `Add a small rainbow flag tattoo on ${trimmed}`
    : 'Add a small rainbow flag tattoo on visible skin area, not covering face';

  const promptStructure: PromptStructure = {
    edit: editDescription,
    style: 'Natural, realistic, professionally done tattoo',
    constraints: {
      preserve: ['face', 'hair', 'expression', 'pose', 'clothing', 'background'],
      requirements: ['natural integration with skin tone', 'match lighting and shadows'],
    },
    quality: 'Realistic tattoo appearance, natural integration',
  };

  return JSON.stringify(promptStructure, null, 2);
}

// ============================================================================
// Routes
// ============================================================================

/**
 * POST /prompt - Edit an uploaded image with FLUX image-to-image
 * Requires authentication and image upload
 */
router.post(
  '/prompt',
  requireAuth,
  requireAiConsent,
  upload.single('image'),
  validateBody(promptRequestSchema),
  async (req: TypedRequest<PromptRequestBody>, res: Response) => {
    try {
      const userId = req.user?.id;

      if (!userId) {
        log.debug('[Image Edit] Request rejected: User ID not found');
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      const userText = req.body.text || req.body.instruction || '';
      const isPrecision = req.body.precision === 'true' || req.body.precision === true;
      log.debug(
        `[Image Edit] Processing request with instruction: "${userText?.substring(0, 100)}..." (User: ${userId}, Precision: ${isPrecision})`
      );

      if (!userText || userText.trim().length === 0) {
        log.debug('[Image Edit] Request rejected: Missing text instruction');
        return res.status(400).json({ success: false, error: 'Missing text instruction' });
      }

      if (!req.file) {
        log.debug('[Image Edit] Request rejected: Missing image file');
        return res.status(400).json({ success: false, error: 'Missing image file' });
      }

      log.debug(
        `[Image Edit] Processing image: ${req.file.originalname}, size: ${Math.round(req.file.size / 1024)}KB, type: ${req.file.mimetype}`
      );

      const now = new Date();
      const today = now.toISOString().split('T')[0];
      const baseDir = uploadsPath('flux', 'edits', today);
      if (!fs.existsSync(baseDir)) {
        fs.mkdirSync(baseDir, { recursive: true });
      }

      const originalExt = path.extname(req.file.originalname || '').toLowerCase();
      const guessedExt =
        req.file.mimetype === 'image/png'
          ? '.png'
          : req.file.mimetype === 'image/jpeg'
            ? '.jpg'
            : originalExt || '.bin';
      const safeBase = now.toISOString().replace(/[:.]/g, '-');
      const filename = `input_${safeBase}${guessedExt}`;
      const filePath = path.join(baseDir, filename);
      fs.writeFileSync(filePath, req.file.buffer);

      const stats = fs.statSync(filePath);
      const relativePath = path.join('uploads', 'flux', 'edits', today, filename);

      const requestType: ImageEditType = (req.body.type as ImageEditType) || 'green-edit';
      const prompt =
        requestType === 'ally-maker'
          ? buildAllyMakerPrompt(userText, isPrecision)
          : requestType === 'universal'
            ? buildUniversalPrompt(userText)
            : buildGreenEditPrompt(userText, isPrecision);

      // Diese Route hat zwingend ein Referenzbild (req.file, siehe 400 oben):
      // die zentrale referenzabhängige Wahl routet Melious damit auf BFL Flux
      // Klein — Melious lehnt Referenzbilder ab.
      const userModel =
        IMAGE_MODEL_BY_ID[resolveImageEditModel(await getImageModelForUser(userId), 1)];
      const cost = treeCostForImage(userModel.costMultiplier);
      const budget = getTreeBudget();
      const reservation = await budget.reserve(userId, cost);
      if (!reservation.ok) {
        if (reservation.reason === 'unavailable') {
          return res
            .status(503)
            .json({ success: false, error: new TreeBudgetUnavailableError().message });
        }
        log.debug(`[Image Edit] Request rejected: User ${userId} has reached the tree budget`);
        const message = treeBudgetSpentMessage(reservation.status, cost);
        return res.status(429).json({
          success: false,
          error: message,
          data: toTreeBudgetStatusDto(reservation.status),
          message,
        });
      }

      log.debug(`[Image Edit] Starting image generation with model ${userModel.id}`);
      let generationResult: FluxGenerationResult;
      try {
        // Inside the try: a failing `create()` would otherwise keep the booking.
        const flux = await FluxImageService.create(
          userModel.backend,
          userModel.modelPath,
          userModel.resolution
        );
        generationResult = (await flux.generateFromImage(
          prompt,
          req.file.buffer,
          req.file.mimetype,
          { output_format: 'jpeg', safety_tolerance: 2 }
        )) as FluxGenerationResult;
      } catch (error) {
        await budget.release(userId, cost, reservation.status.day);
        throw error;
      }
      const { request, result, stored } = generationResult;

      log.debug(
        `[Image Edit] Image generation completed successfully, output size: ${Math.round(stored.size / 1024)}KB`
      );

      const fluxImageBuffer = Buffer.from(stored.base64, 'base64');
      const labeledBuffer = await applyKiLabel(fluxImageBuffer);
      const labeledBase64 = labeledBuffer.toString('base64');
      fs.writeFileSync(stored.filePath, labeledBuffer);

      return res.json({
        success: true,
        prompt,
        request: { id: request.id, polling_url: request.polling_url },
        result: { status: result.status, sample: result.result.sample },
        inputImage: {
          filename,
          path: filePath,
          relativePath,
          size: stats.size,
          mimetype: req.file.mimetype,
        },
        image: {
          path: stored.filePath,
          relativePath: stored.relativePath,
          filename: stored.filename,
          size: labeledBuffer.length,
          base64: `data:image/jpeg;base64,${labeledBase64}`,
        },
        mode: 'pro',
        usage: toTreeBudgetStatusDto(reservation.status),
      });
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const typed = error as {
        type?: string;
        retryable?: boolean;
        response?: { status?: number; data?: unknown };
      };
      log.error('[Image Edit] Error during image generation:', errMsg);
      if (typed.response?.status) {
        log.error('[Image Edit] API response status:', typed.response.status);
        log.error('[Image Edit] API response data:', typed.response.data);
      }

      const statusCode =
        typed.type === 'validation'
          ? 400
          : typed.type === 'billing'
            ? 402
            : typed.retryable === false
              ? 400
              : 500;

      return res.status(statusCode).json({
        success: false,
        error: errMsg || 'Failed to generate image',
        type: typed.type || 'unknown',
        retryable: typed.retryable || false,
        ...(typed.type === 'network' && {
          hint: 'Please check your internet connection and try again',
        }),
        ...(typed.type === 'billing' && { hint: 'Please add credits to your BFL account' }),
        ...(typed.type === 'server' && {
          hint: 'The service is temporarily unavailable. Please try again in a few minutes',
        }),
      });
    }
  }
);

/**
 * POST /generate - Generate or edit image with FLUX (supports both text-to-image and image-to-image)
 * Requires authentication, image upload is optional
 */
router.post(
  '/generate',
  requireAuth,
  requireAiConsent,
  upload.single('image'),
  validateBody(promptRequestSchema),
  async (req: TypedRequest<PromptRequestBody>, res: Response) => {
    try {
      const userId = req.user?.id;

      if (!userId) {
        log.debug('[Image Edit Generate] Request rejected: User ID not found');
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }

      const userText = req.body.text || req.body.instruction || '';
      const isPrecision = req.body.precision === 'true' || req.body.precision === true;
      log.debug(
        `[Image Edit Generate] Processing request with instruction: "${userText?.substring(0, 100)}..." (User: ${userId}, Precision: ${isPrecision})`
      );

      if (!userText || userText.trim().length === 0) {
        log.debug('[Image Edit Generate] Request rejected: Missing text instruction');
        return res.status(400).json({ success: false, error: 'Missing text instruction' });
      }

      const now = new Date();
      const today = now.toISOString().split('T')[0];
      let inputPath: string | null = null;

      if (req.file) {
        const inputDir = uploadsPath('flux', 'edits', today);
        fs.mkdirSync(inputDir, { recursive: true });
        const originalExt = path.extname(req.file.originalname || '').toLowerCase();
        const guessedExt =
          req.file.mimetype === 'image/png'
            ? '.png'
            : req.file.mimetype === 'image/jpeg'
              ? '.jpg'
              : originalExt || '.bin';
        const safeBase = now.toISOString().replace(/[:.]/g, '-');
        const inputFilename = `input_${safeBase}${guessedExt}`;
        inputPath = path.join(inputDir, inputFilename);
        fs.writeFileSync(inputPath, req.file.buffer);
      }

      const requestType: ImageEditType = (req.body.type as ImageEditType) || 'green-edit';
      const prompt =
        requestType === 'ally-maker'
          ? buildAllyMakerPrompt(userText, isPrecision)
          : requestType === 'universal'
            ? buildUniversalPrompt(userText)
            : buildGreenEditPrompt(userText, isPrecision);

      // req.file ist hier optional: nur MIT Referenzbild wird die zentrale
      // referenzabhängige Wahl aktiv (Melious → BFL Flux Klein); ohne Bild
      // bleibt das Text-zu-Bild-Default (im DE-Kontext Melious) stehen.
      const userModel =
        IMAGE_MODEL_BY_ID[
          resolveImageEditModel(await getImageModelForUser(userId), req.file ? 1 : 0)
        ];
      const cost = treeCostForImage(userModel.costMultiplier);
      const budget = getTreeBudget();
      const reservation = await budget.reserve(userId, cost);
      if (!reservation.ok) {
        if (reservation.reason === 'unavailable') {
          return res
            .status(503)
            .json({ success: false, error: new TreeBudgetUnavailableError().message });
        }
        log.debug(
          `[Image Edit Generate] Request rejected: User ${userId} has reached the tree budget`
        );
        const message = treeBudgetSpentMessage(reservation.status, cost);
        return res.status(429).json({
          success: false,
          error: message,
          data: toTreeBudgetStatusDto(reservation.status),
          message,
        });
      }

      let generationResult: FluxGenerationResult;

      try {
        // Inside the try: a failing `create()` would otherwise keep the booking.
        const flux = await FluxImageService.create(
          userModel.backend,
          userModel.modelPath,
          userModel.resolution
        );
        if (req.file) {
          generationResult = (await flux.generateFromImage(
            prompt,
            req.file.buffer,
            req.file.mimetype,
            { output_format: 'jpeg', safety_tolerance: 2 }
          )) as FluxGenerationResult;
        } else {
          generationResult = (await flux.generateFromPrompt(prompt, {
            output_format: 'jpeg',
            safety_tolerance: 2,
          })) as FluxGenerationResult;
        }
      } catch (error) {
        await budget.release(userId, cost, reservation.status.day);
        throw error;
      }

      const { request, result, stored } = generationResult;

      log.debug(
        `[Image Edit Generate] Image generation completed successfully, output size: ${Math.round(stored.size / 1024)}KB`
      );

      const fluxImageBuffer = Buffer.from(stored.base64, 'base64');
      const labeledBuffer = await applyKiLabel(fluxImageBuffer);
      const labeledBase64 = labeledBuffer.toString('base64');
      fs.writeFileSync(stored.filePath, labeledBuffer);

      return res.json({
        success: true,
        prompt,
        request: { id: request.id, polling_url: request.polling_url },
        result: { status: result.status, sample: result.result.sample },
        image: {
          path: stored.filePath,
          relativePath: stored.relativePath,
          filename: stored.filename,
          size: labeledBuffer.length,
          base64: `data:image/jpeg;base64,${labeledBase64}`,
        },
        mode: 'pro',
        usage: toTreeBudgetStatusDto(reservation.status),
      });
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const typed = error as {
        type?: string;
        retryable?: boolean;
        response?: { status?: number; data?: unknown };
      };
      log.error('[Image Edit Generate] Error during image generation:', errMsg);
      if (typed.response?.status) {
        log.error('[Image Edit Generate] API response status:', typed.response.status);
        log.error('[Image Edit Generate] API response data:', typed.response.data);
      }

      const statusCode =
        typed.type === 'validation'
          ? 400
          : typed.type === 'billing'
            ? 402
            : typed.retryable === false
              ? 400
              : 500;

      return res.status(statusCode).json({
        success: false,
        error: errMsg || 'Failed to generate image',
        type: typed.type || 'unknown',
        retryable: typed.retryable || false,
        ...(typed.type === 'network' && {
          hint: 'Please check your internet connection and try again',
        }),
        ...(typed.type === 'billing' && { hint: 'Please add credits to your BFL account' }),
        ...(typed.type === 'server' && {
          hint: 'The service is temporarily unavailable. Please try again in a few minutes',
        }),
      });
    }
  }
);

export default router;
