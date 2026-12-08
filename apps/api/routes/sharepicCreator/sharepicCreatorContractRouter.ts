/**
 * Free-text sharepic creator (experimental). The client drives the loop —
 * draft, render with the canvas editor, review, patch — see
 * `packages/contracts/src/contracts/sharepicCreatorContract.ts`.
 */
import {
  sharepicCreatorContract,
  sharepicSizeSchema,
  type UserProfile,
} from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { requestedBrand } from '../../services/sharepicCreator/brandWords.js';
import { createCutOutPainter } from '../../services/sharepicCreator/cutOut.js';
import { DraftFailedError, draftSharepic } from '../../services/sharepicCreator/draftAgent.js';
import { draftFailedBody } from '../../services/sharepicCreator/draftFailure.js';
import { createIllustrationPainter } from '../../services/sharepicCreator/illustrations.js';
import { draftNextSeite, NoFittingSeiteError } from '../../services/sharepicCreator/nextSeite.js';
import { analyzePhoto, loadOwnPhoto } from '../../services/sharepicCreator/photoAnalysis.js';
import { reviewSharepic } from '../../services/sharepicCreator/review.js';
import { createScenePainter } from '../../services/sharepicCreator/sceneBackground.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('sharepicCreatorContractRouter');

const s = initServer();

/** The painters a draft may call, on the user's own quota. */
const paintersFor = (userId: string) => ({
  scene: createScenePainter(userId),
  illustrations: createIllustrationPainter(userId),
  cutOut: createCutOutPainter(userId),
});

export const sharepicCreatorContractRouter = s.router(sharepicCreatorContract, {
  draft: async ({ req, body }) => {
    const user: UserProfile = getAuthedUser(req);
    const locale = body.locale ?? (user.locale === 'de-AT' ? 'de-AT' : 'de-DE');
    // A revision keeps its draft's design; a first draft takes the picked or named one.
    const brand = body.current ? null : (body.brand ?? requestedBrand(body.prompt));
    try {
      return {
        status: 200 as const,
        body: await draftSharepic(
          body.prompt,
          locale,
          body.current ?? null,
          body.photos ?? [],
          paintersFor(user.id),
          // Only a picked chip fixes the form; the request's words are read by the model.
          body.form ?? null,
          body.prompt,
          body.focus ?? null,
          null,
          false,
          brand,
          false,
          body.prompt,
          // The web creator ships with the contracts it renders; the app has no door here.
          sharepicSizeSchema.options
        ),
      };
    } catch (err) {
      if (!(err instanceof DraftFailedError)) throw err;
      log.warn(`draft failed: ${err.message}`);
      return { status: 502 as const, body: draftFailedBody(err) };
    }
  },
  nextSeite: async ({ req, body }) => {
    const user: UserProfile = getAuthedUser(req);
    const locale = body.locale ?? (user.locale === 'de-AT' ? 'de-AT' : 'de-DE');
    try {
      return {
        status: 200 as const,
        body: await draftNextSeite({
          candidates: body.candidates,
          deck: body.deck,
          format: body.format,
          locale,
          brand: body.brand ?? 'gruene',
          painters: paintersFor(user.id),
        }),
      };
    } catch (err) {
      if (err instanceof NoFittingSeiteError) {
        return {
          status: 422 as const,
          body: { error: 'Keine der Vorlagen passt zu diesem Format.' },
        };
      }
      if (!(err instanceof DraftFailedError)) throw err;
      log.warn(`next Seite failed: ${err.message}`);
      return { status: 502 as const, body: draftFailedBody(err) };
    }
  },
  review: async ({ req, body }) => {
    getAuthedUser(req);
    return {
      status: 200 as const,
      body: await reviewSharepic(body.spec, body.prompt, body.image, body.mode ?? 'draft'),
    };
  },
  analyzePhoto: async ({ req, body }) => {
    const user: UserProfile = getAuthedUser(req);
    const { getSharedMediaService } = await import('../share/shareServices.js');
    const image = await loadOwnPhoto(body.url, user.id, await getSharedMediaService());
    if (!image) {
      return { status: 404 as const, body: { error: 'Das Foto wurde nicht gefunden.' } };
    }
    return { status: 200 as const, body: await analyzePhoto(image) };
  },
});

export function mountSharepicCreatorContractRouter(app: Application): void {
  createExpressEndpoints(sharepicCreatorContract, sharepicCreatorContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'sharepicCreatorContract'),
  });
}
