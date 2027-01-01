/**
 * The MCP sharepic widget's work, without the DOM: read what `create_sharepic`
 * handed over, compose and render with signed photo URLs, let the review patch
 * it, and build the canvas body for `sharepic_save`.
 *
 * Two photo sources on purpose: the render loads each photo by the signed
 * absolute URL the server minted (the sandbox has no session), while the saved
 * canvas is seeded exactly as a chat mint is (`chatMintBody`), with the
 * ordinary relative paths the studio resolves for its own user.
 */
import { type ComposedSharepic } from '@gruenerator/canvas-editor/composer';
import {
  sharepicPhotoAttributionSchema,
  sharepicSpecSchema,
  type SharepicPatchOp,
  type SharepicReviewResponse,
  type SharepicPhotoAttribution,
  type SharepicSpec,
} from '@gruenerator/contracts';
import { z } from 'zod';

import { reviseWithReview } from '../features/image-studio/freitext/sharepicRevisionLoop';

export const widgetDraftSchema = z.object({
  spec: sharepicSpecSchema,
  attributions: z.array(sharepicPhotoAttributionSchema.nullable()),
  brief: z.string(),
  photoUrls: z.record(z.string(), z.string()),
  appBase: z.string(),
});
export type WidgetDraft = z.infer<typeof widgetDraftSchema>;

/** A free sharepic: the server drew it, the widget only shows and saves the pictures. */
export const widgetFreehandSchema = z.object({
  gestaltung: z.literal('frei'),
  entwurf: z.string(),
  appBase: z.string(),
});
export type WidgetFreehand = z.infer<typeof widgetFreehandSchema>;

export interface WidgetMintBody {
  canvasType: string;
  initialProps: Record<string, unknown>;
  format: string | null;
  title: string | null;
}

export interface WidgetFlowDeps {
  compose: (
    spec: SharepicSpec,
    attributions: (SharepicPhotoAttribution | null)[],
    photoSrc: (ref: string) => string
  ) => Promise<ComposedSharepic>;
  render: (composed: ComposedSharepic) => Promise<string[] | null>;
  /** The rendered slides as the review sees them; null when the review could not run. */
  review: (
    spec: SharepicSpec,
    brief: string,
    previews: string[]
  ) => Promise<SharepicReviewResponse | null>;
  applyPatch: (spec: SharepicSpec, patch: SharepicPatchOp[]) => SharepicSpec;
  mint: (
    spec: SharepicSpec,
    attributions: (SharepicPhotoAttribution | null)[]
  ) => Promise<WidgetMintBody>;
}

export interface WidgetResult {
  spec: SharepicSpec;
  previews: string[];
  hinweise: string[];
  mintBody: WidgetMintBody;
}

/** A photo the server did not sign renders as no photo, never as a request to the sandbox. */
export const widgetPhotoSrc =
  (photoUrls: Record<string, string>) =>
  (ref: string): string =>
    photoUrls[ref] ?? '';

/** Null when the slides could not be rendered. */
export async function runWidgetDraft(
  draft: WidgetDraft,
  deps: WidgetFlowDeps
): Promise<WidgetResult | null> {
  const photoSrc = widgetPhotoSrc(draft.photoUrls);
  const revised = await reviseWithReview({
    spec: draft.spec,
    attributions: draft.attributions,
    brief: draft.brief,
    deps: {
      compose: (spec, attributions) => deps.compose(spec, attributions, photoSrc),
      render: deps.render,
      review: ({ spec, brief, previews }) => deps.review(spec, brief, previews),
      applyPatch: deps.applyPatch,
    },
  });
  if (!revised?.previews) return null;
  return {
    spec: revised.spec,
    previews: revised.previews,
    hinweise: revised.hinweise,
    mintBody: await deps.mint(revised.spec, draft.attributions),
  };
}
