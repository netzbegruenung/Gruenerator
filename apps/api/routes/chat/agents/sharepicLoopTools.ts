/**
 * Loop tools for the chat sharepic: `read_sharepic` and `edit_sharepic`. They
 * act on the creator sharepic of the thread (`resolveLoopSharepicTarget`), so
 * the model no longer has to claim an edit it cannot make. The regex lane in
 * `earlyHandlerStage` stays in front of the loop; these catch the follow-ups
 * it misses.
 */
import {
  parseSharepicChatProps,
  sameSharepicSpec,
  sharepicFormatForSize,
  sharepicSizeLabel,
  sharepicSizeSchema,
  stripInlineMarks,
  type SharepicSpec,
  type SharepicVariant,
} from '@gruenerator/contracts';
import { sharepicRevisionChanges } from '@gruenerator/shared/image-studio';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { DraftFailedError, textsOf } from '../../../services/sharepicCreator/draftAgent.js';
import { draftFailedText } from '../../../services/sharepicCreator/draftFailure.js';
import { toUserFacingMessage } from '../../../utils/errors/index.js';
import { createLogger } from '../../../utils/logger.js';
import { ARTIFACT_CONFIRMATION_TEXTS } from '../services/artifactConfirmations.js';
import { berichtFuerKi } from '../services/sharepicBericht.js';
import {
  resizeCreatorSharepic,
  reviewHint,
  reviseCreatorSharepic,
} from '../services/sharepicCreatorVariant.js';
import { resolveLoopSharepicTarget } from '../services/sharepicLoopTarget.js';
import { regionPosition, withRegionHint } from '../services/sharepicRegionHit.js';
import {
  allowedSharepicSizes,
  priorSizeRefusal,
  sizeUnavailableText,
} from '../services/sharepicSizes.js';
import { photosForTurn } from '../services/sharepicTurnPhotos.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { SSEWriter } from '../services/sseHelpers.js';

const log = createLogger('SharepicLoopTools');

/** Each draft is two LLM calls plus painters; two edits cover "ändern + nachbessern". */
export const MAX_SHAREPIC_EDITS_PER_TURN = 2;

const NO_TARGET =
  'In diesem Gespräch gibt es kein Sharepic aus dem Creator. Vorlagen-Sharepics lassen sich im Studio bearbeiten.';

interface LoopToolCtx {
  sse: SSEWriter;
  state: ChatGraphState;
  threadId: string;
}

function describeBackground(background: SharepicSpec['slides'][number]['background']): string {
  return Object.entries(background)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(', ');
}

/**
 * Lesbar statt JSON: im Split-Modus erreicht nur ein Textfeld den Schreiber
 * (`PAYLOAD_TOOLS`) — live 11.10.2026 lag „grasgruen" im Ergebnis, und die
 * Antwort sagte „Ich kann nicht sehen, welche Farbe das Sharepic hat".
 */
function describeSpec(spec: SharepicSpec): string {
  const slides = spec.slides
    .map((slide, index) => {
      const texts = textsOf(slide)
        .map((text) => `„${stripInlineMarks(text).trim()}"`)
        .join(', ');
      return (
        `Folie ${index + 1}: Hintergrund (${describeBackground(slide.background)}); ` +
        `Position ${slide.position}; Bausteine ${slide.items.map((item) => item.type).join(', ')}; ` +
        `Texte ${texts || '—'}`
      );
    })
    .join('\n');
  return `Größe ${sharepicSizeLabel(spec.format)}\n${slides}`;
}

export function makeReadSharepicTool(ctx: LoopToolCtx): Tool {
  const { state, threadId } = ctx;
  return tool({
    description: `Liest ein Sharepic/Karussell dieses Gesprächs: Folien, Hintergrund und alle Texte. Kein Bild, keine Änderung.

NUTZE bei Fragen zum Sharepic ("was steht drauf", "wie viele Folien") und vor einer Änderung nur, wenn unklar ist, welches Feld oder welches Sharepic gemeint ist. Standard ist die geöffnete Karte.

Fotos des Turns gehen automatisch mit; was fehlt oder geändert wurde, steht im Ergebnis unter "bericht" – sag es der Person.`,
    inputSchema: z.object({
      variantId: z
        .string()
        .optional()
        .describe('ID eines bestimmten Sharepics; leer = die geöffnete bzw. neueste Karte'),
    }),
    execute: async ({ variantId }) => {
      const target = await resolveLoopSharepicTarget(threadId, state.currentSharepic, variantId);
      const spec = target?.props.creatorSpec;
      if (!target || !spec) return { error: NO_TARGET };
      return {
        variantId: target.prior.variantId,
        slideCount: spec.slides.length,
        beschreibung: describeSpec(spec),
        bericht: berichtFuerKi(target.props.bericht ?? []),
      };
    },
  });
}

export function makeEditSharepicTool(ctx: LoopToolCtx): Tool {
  const { sse, state, threadId } = ctx;
  // Counts drafts that STARTED: a call the loop wrote off on timeout keeps drafting.
  let drafts = 0;
  return tool({
    description: `Überarbeitet ein bestehendes Sharepic/Karussell dieses Gesprächs: Texte, Aufbau, Hintergrund, Folien. Es entsteht eine neue Karte; die alte bleibt.

NUTZE bei JEDER Änderung an einem vorhandenen Sharepic. Ohne variantId ist die geöffnete (sonst die neueste) Karte das Ziel. "anweisung" ist der Wortlaut der Person, ergänzt um konkrete Texte. Fasse Änderungen in einen Aufruf. NICHT für ein neues Sharepic.

Größe (Seitenverhältnis) ändern: NUR über "groesse" (${sharepicSizeSchema.options.join(', ')}), nie über "anweisung" – das Sharepic wird dann ohne Neuentwurf auf die neue Größe gesetzt, Texte und Gestaltung bleiben. Eine andere Größe (z. B. 16:9) gibt es nicht – sag das, statt sie zu versprechen.

Fotos des Turns gehen automatisch mit. Was sich wirklich geändert hat, steht im Ergebnis unter "summary", was fehlt unter "bericht" – nenne der Person nur das.`,
    inputSchema: z.object({
      anweisung: z
        .string()
        .optional()
        .describe(
          'Was geändert werden soll — im Wortlaut der Person, mit konkreten Texten. Leer lassen, wenn nur die Größe wechselt.'
        ),
      groesse: sharepicSizeSchema
        .optional()
        .describe(
          'Neue Größe: 4:5 (Standard-Beitrag), 3:4, 1:1 (quadratisch, z. B. für Facebook), 9:16 (Story). Nur setzen, wenn die Person eine andere Größe verlangt.'
        ),
      variantId: z
        .string()
        .optional()
        .describe('ID eines bestimmten Sharepics; leer = die geöffnete bzw. neueste Karte'),
    }),
    execute: async ({ anweisung: rawOrder, groesse, variantId }, options) => {
      const anweisung = rawOrder?.trim() ?? '';
      if (!anweisung && !groesse) return { error: 'Sag, was am Sharepic geändert werden soll.' };
      // A shipped app drops a spec in a size its bundled enum lacks: refuse it, send no card.
      const allowed = allowedSharepicSizes(state);
      if (groesse && !allowed.includes(groesse)) {
        const unavailable = sizeUnavailableText(groesse, allowed);
        state.editorEditUnchanged = unavailable;
        return { error: unavailable, unchanged: true };
      }
      const target = await resolveLoopSharepicTarget(threadId, state.currentSharepic, variantId);
      const original = target?.props.creatorSpec;
      if (!target || !original) return { error: NO_TARGET };

      // The size is set, not drafted: a model asked to „resize“ rewrites texts along the way.
      const spec: SharepicSpec =
        groesse && groesse !== sharepicSizeLabel(original.format)
          ? { ...original, format: sharepicFormatForSize(groesse) }
          : original;
      // A redraft keeps the sharepic's own size; one this client cannot show is refused,
      // not resized. A size-only change to a known size (below) stays possible.
      const priorRefusal = anweisung ? priorSizeRefusal(spec.format, allowed) : null;
      if (priorRefusal) {
        state.editorEditUnchanged = priorRefusal;
        return { error: priorRefusal, unchanged: true };
      }
      const done = (
        variant: SharepicVariant,
        revised: SharepicSpec,
        unmet: string | null = null
      ) => {
        sse.send('sharepic_complete', {
          message: 'Sharepic überarbeitet',
          variants: [variant],
          // A size change alone wrote no text: the review has nothing to judge, and
          // its patch would rewrite words the person already accepted.
          ...(anweisung ? reviewHint({ brief: anweisung, mode: 'edit' }) : {}),
        });
        // Facts read off the two specs, never the wording of the request: a size the creator
        // could not build came back as „Format auf 1:1" with a green tick.
        const changes = sharepicRevisionChanges(original, revised).slice(0, 400);
        const summary = `Sharepic überarbeitet (${revised.slides.length} Folie(n), Größe ${sharepicSizeLabel(revised.format)}): ${changes}`;
        state.chatSharepicEdits = [...(state.chatSharepicEdits ?? []), summary];
        // The draft's own report of what it could not do: the planner and the writer both get it.
        // The last call decides: a later call that reports nothing clears an earlier report.
        state.chatSharepicUnmet = unmet;
        const bericht = berichtFuerKi(parseSharepicChatProps(variant.initialProps)?.bericht ?? []);
        return {
          variantId: variant.id,
          unchanged: false,
          summary,
          ...(unmet && { nichtUmgesetzt: unmet }),
          bericht,
          variants: [variant],
        };
      };
      if (!anweisung) {
        if (spec === original) {
          const same = `Das Sharepic hat schon die Größe ${groesse}.`;
          state.editorEditUnchanged = same;
          return { error: same, unchanged: true };
        }
        return done(
          resizeCreatorSharepic({ prior: target.prior, props: target.props, format: spec.format! }),
          spec
        );
      }

      if (drafts >= MAX_SHAREPIC_EDITS_PER_TURN) {
        return {
          error:
            'In diesem Zug wurde das Sharepic schon zweimal überarbeitet — weitere Änderungen bitte in der nächsten Nachricht.',
        };
      }
      drafts += 1;
      sse.send('image_start', { message: 'Überarbeite dein Sharepic…' });
      try {
        // A photo problem must not fail the edit: it goes on without photos and says so.
        const { photos, bericht: photoBericht } = await photosForTurn(
          state,
          target.prior.props
        ).catch((error: unknown) => {
          log.warn(
            `Fotos nicht geladen: ${error instanceof Error ? error.message : String(error)}`
          );
          return {
            photos: [],
            bericht: [{ art: 'gestaltung', text: 'Die Fotos konnte ich nicht laden.' } as const],
          };
        });
        // Creator specs carry no element boxes, so the hint is slide + position only.
        const region = state.currentSharepic?.region;
        // `offen` is the draft's report, not variant data: it must not reach the card.
        const { offen, ...variant } = await reviseCreatorSharepic({
          reportUnmet: true,
          instruction: region
            ? withRegionHint(
                anweisung,
                { fields: [], position: regionPosition(region) },
                spec.slides.length > 1 ? region.page + 1 : null
              )
            : anweisung,
          prior: target.prior,
          spec,
          userId: state.agentConfig?.userId ?? null,
          photos,
          photoBericht,
          sizes: allowed,
        });
        // The loop wrote this call off (timeout) and told the model it failed —
        // a late card would change the sharepic behind that answer.
        if (options?.abortSignal?.aborted) {
          return { error: 'Die Änderung am Sharepic hat zu lange gedauert.' };
        }
        const revised = (variant.initialProps as { creatorSpec?: SharepicSpec }).creatorSpec;
        if (revised && sameSharepicSpec(revised, original)) {
          // `error` marks the step as failed, so the no-phantom-edit guard still applies.
          // The tool card shows `error` verbatim: it carries the person's text, no model instruction (#5512).
          state.editorEditUnchanged = ARTIFACT_CONFIRMATION_TEXTS.sharepicUnchanged;
          // The draft's reason is model text: it goes to the planner and the writer note, never into `error`.
          state.chatSharepicUnmet = offen ?? null;
          return {
            error: ARTIFACT_CONFIRMATION_TEXTS.sharepicUnchanged,
            unchanged: true,
            ...(offen && { nichtUmgesetzt: offen }),
          };
        }
        return done(variant, revised ?? spec, offen ?? null);
      } catch (error) {
        if (error instanceof DraftFailedError) {
          log.warn(`Sharepic-Überarbeitung gescheitert: ${error.message}`);
          const message = draftFailedText(
            'Die Überarbeitung ist nicht gelungen.',
            error,
            'Formuliere die Änderung etwas genauer und versuch es noch einmal.'
          );
          return { error: message };
        }
        log.error('Sharepic-Überarbeitung fehlgeschlagen:', error);
        return { error: toUserFacingMessage(error, 'Sharepic-Überarbeitung fehlgeschlagen') };
      }
    },
  });
}
