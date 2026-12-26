import { type VideoAiTimeline } from '@gruenerator/contracts';

export interface CaptionSentence {
  unitId: string;
  text: string;
}

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * The cut's captions as sentences, in the order they are spoken there. Empty
 * when a word carries no `unitId` (older server): the text could then not be
 * sent back as a correction.
 */
export function captionSentences(words: VideoAiTimeline['words']): CaptionSentence[] {
  const units = new Map<string, string[]>();
  for (const word of words) {
    if (!word.unitId) return [];
    units.set(word.unitId, [...(units.get(word.unitId) ?? []), word.text]);
  }
  return [...units]
    .map(([unitId, texts]) => ({ unitId, text: squash(texts.join(' ')) }))
    .filter((s) => s.text !== '');
}

/** The sentences whose draft says something else than the caption now does. */
export function changedSentences(
  sentences: readonly CaptionSentence[],
  drafts: ReadonlyMap<string, string>
) {
  return sentences.flatMap(({ unitId, text }) => {
    const draft = drafts.get(unitId);
    const to = draft === undefined ? text : squash(draft);
    return to === text ? [] : [{ unitId, from: text, to }];
  });
}
