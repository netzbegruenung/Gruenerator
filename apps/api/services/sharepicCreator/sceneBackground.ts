/**
 * A painted background for the sharepic creator: FLUX 3 paints only the scene
 * and leaves the side the text goes on calm; the creator sets headline,
 * diagram and label on top as real layers (see `flux3-layout-canvas`: FLUX
 * never sets CD text). The image goes into the user's media library, and the
 * spec carries it as `ki:<shareToken>`.
 */
import fs from 'node:fs';

import {
  type Flux3Bbox,
  type Flux3Layout,
  sharepicSizeLabel,
  type SharepicFormat,
  type SharepicOwnPhoto,
  type SharepicTextSide,
} from '@gruenerator/contracts';
import { IMAGE_MODEL_BY_ID } from '@gruenerator/shared/models';

import { createLogger } from '../../utils/logger.js';
import { currentRestrictImageCost } from '../ai/modelCostPolicy.js';
import { serializeLayout } from '../flux/flux3Boxes.js';
// DB-freie Modellwahl (flux/referenceImages) — NICHT user/imageModelPreference:
// das würde den ProfileService samt DB/Qdrant in reine Modellwahl-Module
// (und deren Tests) ziehen (Review #6639 Runde 5).
import { FluxImageService, deImageEditModel } from '../flux/index.js';
import { getSharedMediaService } from '../sharedMediaService.js';
import { getTreeBudget, treeBudgetSpentMessage, treeCostForImage } from '../trees/index.js';

import { loadOwnPhoto } from './photoAnalysis.js';

const log = createLogger('sharepicCreator:scene');

/**
 * FLUX 3 at 1k: a feed post needs no more, and it costs one image.
 *
 * DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md): im beschränkten
 * Kontext malt der Szenen-Hintergrund mit FLUX.2 [klein] über Melious
 * (`regolo-image`) statt mit dem teuren BFL-Modell — automatische
 * Hintergrundgenerierung ist kein bewusster BFL-Wunsch.
 */
export function sceneModel(hasReference = false) {
  if (!currentRestrictImageCost()) return IMAGE_MODEL_BY_ID['flux-pro'];
  // DE-Kontext: referenzabhängig über die zentrale Wahl (deImageEditModel) —
  // ohne Referenzbild FLUX.2 [klein] über Melious; MIT Referenz (Personenfoto)
  // BFL Flux Klein, denn Melious lehnt Referenzbilder ab.
  return IMAGE_MODEL_BY_ID[deImageEditModel(hasReference ? 1 : 0)];
}

export interface SceneRequest {
  /** English scene description, written by the draft model — never text or numbers. */
  motiv: string;
  textSeite: SharepicTextSide;
  format: SharepicFormat | undefined;
  /** An `upload:N` own photo with a person: FLUX paints that person into the scene. */
  person?: string;
}

export type SceneResult = { ok: true; ref: string } | { ok: false; hinweis: string };
export type ScenePainter = (
  scene: SceneRequest,
  /** The person's own photos; `person` is read through the `url` one carries. */
  ownPhotos?: readonly SharepicOwnPhoto[]
) => Promise<SceneResult>;

const PERSON_FALLBACK = 'Das Foto ließ sich nicht in die Szene malen.';

function mimeOf(bytes: Buffer): string {
  if (bytes.subarray(0, 4).toString('latin1') === '\x89PNG') return 'image/png';
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF') return 'image/webp';
  return 'image/jpeg';
}

/**
 * Where the subject goes on the 0–1000 grid, `[top, left, bottom, right]`: the
 * frame minus the text side. Mirrors the composer: a side column is 52 % wide
 * plus the 6.5 % margin, a text block at the top or bottom with its scrim takes
 * up to 62 % (the share `photoTone` measures).
 */
export function subjectBox(textSeite: SharepicTextSide): Flux3Bbox {
  switch (textSeite) {
    case 'unten':
      return [0, 0, 380, 1000];
    case 'oben':
      return [620, 0, 1000, 1000];
    case 'links':
      return [0, 590, 1000, 1000];
    case 'rechts':
      return [0, 0, 1000, 410];
  }
}

const TOWARDS_TEXT: Record<SharepicTextSide, string> = {
  unten: 'towards the bottom',
  oben: 'towards the top',
  links: 'to the left',
  rechts: 'to the right',
};

/**
 * One box only, and the calm side asked for as copy space in the caption. A
 * second box for the text side made FLUX paint two regions with a hard seam at
 * the box edge (#5653); so did asking for that side to be blurred. "Copy space"
 * lets FLUX find something quiet in the same scene (sky, a wall), so the photo
 * stays one shot.
 */
export function sceneLayout(motiv: string, textSeite: SharepicTextSide): Flux3Layout {
  return {
    caption:
      `${motiv.trim()} The subject <motiv> sits in its area. ` +
      `One continuous photo, composed with generous empty copy space ${TOWARDS_TEXT[textSeite]}: ` +
      'a plain, quiet part of the same scene there, such as sky, a wall or softly blurred background, without people or objects. ' +
      'Photorealistic editorial photo, natural light. No text, letters, numbers, signs, labels or arrows anywhere.',
    rows: [{ id: 'motiv', bbox: subjectBox(textSeite), desc: motiv.trim() }],
  };
}

const FALLBACK =
  'Der Hintergrund ließ sich nicht malen – das Sharepic steht auf einer Markenfarbe.';

export function createScenePainter(userId: string): ScenePainter {
  return async ({ motiv, textSeite, format, person }, ownPhotos = []) => {
    // Read before any tree is reserved: a photo that cannot be read costs nothing.
    let reference: { buffer: Buffer; mimeType: string } | null = null;
    if (person) {
      const url = ownPhotos.find((p) => p.id === person)?.url;
      const buffer = url ? await loadOwnPhoto(url, userId, getSharedMediaService()) : null;
      if (!buffer) return { ok: false, hinweis: PERSON_FALLBACK };
      reference = { buffer, mimeType: mimeOf(buffer) };
    }
    const SCENE_MODEL = sceneModel(reference != null);
    const cost = treeCostForImage(SCENE_MODEL.costMultiplier);
    const budget = getTreeBudget();
    const reservation = await budget.reserve(userId, cost);
    if (!reservation.ok) {
      return {
        ok: false,
        hinweis:
          reservation.reason === 'unavailable'
            ? FALLBACK
            : `${treeBudgetSpentMessage(reservation.status, cost)} Das Sharepic steht deshalb auf einer Markenfarbe statt auf einem gemalten Hintergrund.`.slice(
                0,
                300
              ),
      };
    }
    const start = Date.now();
    const seconds = () => Math.round((Date.now() - start) / 1000);
    try {
      const flux = await FluxImageService.create(
        SCENE_MODEL.backend,
        SCENE_MODEL.modelPath,
        SCENE_MODEL.resolution
      );
      const prompt = serializeLayout(sceneLayout(motiv, textSeite));
      const options = { aspect_ratio: sharepicSizeLabel(format) };
      const { stored } = reference
        ? await flux.generateFromImages(prompt, [reference], { ...options, euOnly: true })
        : await flux.generateFromPrompt(prompt, options);
      const share = await getSharedMediaService().uploadMediaFile(userId, {
        fileBuffer: fs.readFileSync(stored.filePath),
        originalFilename: 'sharepic-hintergrund.jpg',
        mimeType: 'image/jpeg',
        title: 'Sharepic-Hintergrund (KI)',
        altText: motiv.slice(0, 300),
        uploadSource: 'ai_generated',
      });
      log.info(`scene painted in ${seconds()} s`);
      return { ok: true, ref: `ki:${share.shareToken}` };
    } catch (error) {
      log.warn(
        `scene failed after ${seconds()} s: ${error instanceof Error ? error.message : String(error)}`
      );
      await budget.release(userId, cost, reservation.status.day);
      return { ok: false, hinweis: FALLBACK };
    }
  };
}
