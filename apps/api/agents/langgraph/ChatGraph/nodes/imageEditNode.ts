/**
 * Image Edit Node
 *
 * Edits images using FLUX image-to-image based on user instructions.
 * Used by the @stadtbegruenen tool mention for green urban transformation.
 */

import { DEFAULT_FLUX_MODEL_ID, IMAGE_MODEL_BY_ID } from '@gruenerator/shared/models';

import { currentRestrictImageCost } from '../../../../services/ai/modelCostPolicy.js';
import {
  FluxImageService,
  buildGreenEditPrompt,
  buildUniversalPrompt,
  type GenerateResult,
  type ReferenceImage,
} from '../../../../services/flux/index.js';
import {
  MAX_REFERENCE_IMAGES,
  deImageEditModel,
  fitToBudget,
} from '../../../../services/flux/referenceImages.js';
import {
  getTreeBudget,
  treeBudgetSpentMessage,
  treeCostForImage,
  TreeBudgetUnavailableError,
} from '../../../../services/trees/index.js';
import { visionService } from '../../../../services/vision/VisionService.js';
import { createLogger } from '../../../../utils/logger.js';

import { extractMessageText } from './classifierHeuristics.js';
import { saveGeneratedImageToMediathek } from './imageMediathek.js';

import type { ChatGraphState, GeneratedImageResult, ImageEditStyle, ImageStyle } from '../types.js';

const log = createLogger('ChatGraph:ImageEditNode');

/**
 * Image edit node implementation.
 * Transforms an attached image using FLUX image-to-image with green urban editing.
 */
export async function imageEditNode(state: ChatGraphState): Promise<Partial<ChatGraphState>> {
  const startTime = Date.now();
  log.info('[ImageEditNode] Starting image editing');

  try {
    const { messages, agentConfig, imageAttachments } = state;

    const lastUserMessage = messages.filter((m) => m.role === 'user').pop();
    const userContent = extractMessageText(lastUserMessage?.content);

    const userId = agentConfig.userId;

    if (!userId) {
      log.warn('[ImageEditNode] No user ID available for rate limiting');
      return {
        generatedImage: null,
        imagePrompt: null,
        imageStyle: null,
        imageTimeMs: Date.now() - startTime,
        error: 'User authentication required for image editing',
      };
    }

    if (!imageAttachments || imageAttachments.length === 0) {
      log.warn('[ImageEditNode] No image attachment provided');
      return {
        generatedImage: null,
        imagePrompt: userContent,
        imageStyle: null,
        imageTimeMs: Date.now() - startTime,
        error: 'Bitte hänge ein Bild an, das bearbeitet werden soll.',
      };
    }

    const attachment = imageAttachments[0];
    if (!attachment) {
      return {
        imageTimeMs: Date.now() - startTime,
        error: 'Bitte hänge ein Bild an, das bearbeitet werden soll.',
      };
    }

    // DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md), AUSSCHLIESSLICH
    // im beschränkten DE-Kontext (BGSt/AT behalten das bisherige Verhalten mit
    // BFL-Default): die Modellwahl läuft zentral über `deImageEditModel` —
    // MIT Referenzbildern (Bildbearbeitung, Personenfotos) BFL Flux Klein,
    // denn Melious lehnt Referenzbilder ab; ein Foto darf nie stillschweigend
    // zu einem völlig neuen Bild werden. Ausserhalb des DE-Kontexts bleibt es
    // beim bisherigen FluxImageService-Default (BFL FLUX 3).
    const deModel = currentRestrictImageCost()
      ? IMAGE_MODEL_BY_ID[deImageEditModel(imageAttachments.length)]
      : null;
    const effectiveModel = deModel ?? IMAGE_MODEL_BY_ID[DEFAULT_FLUX_MODEL_ID];
    // Validierung: das gewählte Modell begrenzt die Referenzbilder (Flux
    // Klein max. 4 laut Katalog) — mehr Anhänge sind ein Fehler, kein
    // stillschweigendes Abschneiden ("Bild 5" würde sonst ins Leere zeigen).
    const maxRefs = effectiveModel.maxReferenceImages ?? MAX_REFERENCE_IMAGES;
    if (imageAttachments.length > maxRefs) {
      log.warn(
        `[ImageEditNode] ${imageAttachments.length} reference images exceed the ${maxRefs} allowed for ${effectiveModel.id}`
      );
      return {
        generatedImage: null,
        imagePrompt: userContent,
        imageStyle: null,
        imageTimeMs: Date.now() - startTime,
        error: `Maximal ${maxRefs} Referenzbilder für ${effectiveModel.name} möglich — du hast ${imageAttachments.length} angehängt.`,
      };
    }

    // Multi-reference: all attached images go to FLUX in order; the user can
    // reference them as "Bild 1", "Bild 2", … One composited result comes back.
    const references: ReferenceImage[] = imageAttachments
      .slice(0, maxRefs)
      .map((a) => ({ buffer: Buffer.from(a.data, 'base64'), mimeType: a.type }));
    const processed = await fitToBudget(references);
    const mimeType = attachment.type;

    // `imageEditStyle` is set by the controller from forcedTools (mention path)
    // or defaulted by the classifier route. `null` falls back to universal so a
    // raw `image_edit` intent without controller wiring still produces a sane
    // edit driven by the user's instruction. With multiple references the
    // green-edit preset is skipped — compositing needs the universal prompt.
    const editStyle: ImageEditStyle =
      references.length > 1 ? 'universal' : (state.imageEditStyle ?? 'universal');
    const prompt =
      editStyle === 'green-edit'
        ? buildGreenEditPrompt(userContent)
        : buildUniversalPrompt(userContent, references.length);
    const resultStyle: ImageStyle = editStyle;
    log.info(
      `[ImageEditNode] Built ${editStyle} prompt (${prompt.length} chars, ${references.length} reference image(s))`
    );

    const cost = treeCostForImage(deModel?.costMultiplier ?? 1);
    const budget = getTreeBudget();
    const reservation = await budget.reserve(userId, cost);
    if (!reservation.ok) {
      if (reservation.reason === 'unavailable') {
        return {
          generatedImage: null,
          imagePrompt: userContent,
          imageStyle: null,
          imageTimeMs: Date.now() - startTime,
          error: new TreeBudgetUnavailableError().message,
        };
      }
      log.info(`[ImageEditNode] User ${userId} has reached the tree budget`);
      return {
        generatedImage: null,
        imagePrompt: userContent,
        imageStyle: null,
        imageTimeMs: Date.now() - startTime,
        error: treeBudgetSpentMessage(reservation.status, cost),
      };
    }

    let generated: GenerateResult;
    try {
      const flux = deModel
        ? await FluxImageService.create(deModel.backend, deModel.modelPath, deModel.resolution)
        : await FluxImageService.create();
      generated = await flux.generateFromImages(prompt, processed, {
        output_format: 'jpeg',
        safety_tolerance: 2,
      });
    } catch (error) {
      await budget.release(userId, cost, reservation.status.day);
      throw error;
    }
    const { stored } = generated;

    const imageTimeMs = Date.now() - startTime;
    log.info(`[ImageEditNode] Image edited in ${imageTimeMs}ms`);

    const imageUrl = `/uploads/flux/results/${stored.relativePath.split('/').slice(-2).join('/')}`;

    const result: GeneratedImageResult = {
      base64: `data:image/jpeg;base64,${stored.base64}`,
      url: imageUrl,
      filename: stored.filename,
      // Bildunterschrift und Artefakt-Label zeigen den Auftrag, nicht das FLUX-JSON.
      prompt: userContent,
      style: resultStyle,
      generationTimeMs: imageTimeMs,
    };
    const shareToken = await saveGeneratedImageToMediathek(userId, stored, userContent);
    if (shareToken) result.shareToken = shareToken;

    // Vision grounding: describe BOTH the original and the edited image so respondNode
    // can narrate the actual change instead of falling back to the model's training prior
    // ("I can't edit images"). Failure here MUST NOT break the edit — degrade gracefully.
    const groundingInstruction = 'Beschreibe in 1-2 kurzen Sätzen sachlich, was zu sehen ist.';
    const originalDataUri = `data:${mimeType};base64,${attachment.data}`;
    const editedDataUri = result.base64;
    const describe = (uri: string, label: string) =>
      visionService
        .analyzeImage(uri, groundingInstruction, { maxTokens: 8000 })
        .catch((err: unknown) => {
          log.warn(
            `[ImageEditNode] vision describe(${label}) failed:`,
            err instanceof Error ? err.message : String(err)
          );
          return null;
        });

    const [originalDesc, editedDesc] = await Promise.all([
      describe(originalDataUri, 'original'),
      describe(editedDataUri, 'edited'),
    ]);
    const imageEditDescriptions =
      originalDesc || editedDesc ? { original: originalDesc, edited: editedDesc } : null;

    return {
      generatedImage: result,
      imagePrompt: userContent,
      imageStyle: resultStyle,
      imageTimeMs,
      imageEditDescriptions,
    };
  } catch (error: unknown) {
    const imageTimeMs = Date.now() - startTime;
    log.error(
      '[ImageEditNode] Error editing image:',
      error instanceof Error ? error.message : String(error)
    );

    let errorMessage = 'Bildbearbeitung fehlgeschlagen. Bitte versuche es erneut.';

    const errObj = error as Record<string, unknown>;
    if (errObj.type === 'billing') {
      errorMessage = 'Bildbearbeitungs-Credits aufgebraucht. Bitte kontaktiere den Administrator.';
    } else if (errObj.type === 'network') {
      errorMessage = 'Netzwerkfehler bei der Bildbearbeitung. Bitte versuche es erneut.';
    } else if (errObj.type === 'validation') {
      errorMessage = 'Ungültige Anfrage für Bildbearbeitung.';
    }

    return {
      generatedImage: null,
      imagePrompt: null,
      imageStyle: null,
      imageTimeMs,
      error: errorMessage,
    };
  }
}
