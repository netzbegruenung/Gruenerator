import {
  SHAREPIC_PROMPT_MAX,
  vorlageFillPrompt,
  type SharepicCreatorLocale,
  type SharepicDraftResponse,
  type SharepicOwnPhoto,
  type SharepicSize,
  type SharepicVorlage,
} from '@gruenerator/contracts';

import { draftSharepic, type SharepicPainters } from './draftAgent.js';

/**
 * A catalogue Vorlage filled with a request: its layout is kept, the words and
 * photos change. Chat and MCP both draft through here, each with its own painters.
 */
export async function draftFromVorlage(args: {
  vorlage: SharepicVorlage;
  /** The request plus any material, before the Vorlage's fill instruction. */
  prompt: string;
  /** The person's own words: only their dates belong on the sharepic. */
  brief: string;
  locale: SharepicCreatorLocale;
  photos: readonly SharepicOwnPhoto[];
  painters: SharepicPainters;
  sizes: readonly SharepicSize[];
}): Promise<SharepicDraftResponse> {
  const { vorlage } = args;
  const draft = await draftSharepic(
    vorlageFillPrompt(args.prompt).slice(0, SHAREPIC_PROMPT_MAX),
    args.locale,
    vorlage.spec,
    args.photos,
    args.painters,
    vorlage.form,
    args.brief,
    null,
    null,
    false,
    null,
    false,
    args.brief,
    false,
    args.sizes
  );
  // A themed Vorlage's theme is part of the look the person picked: the model
  // drops it now and then (a remembrance on plain green), so it is kept here.
  const thema = vorlage.spec.thema;
  return thema && !draft.spec.thema ? { ...draft, spec: { ...draft.spec, thema } } : draft;
}
