import { SPEECH_MAX_CHUNK_CHARS } from '@gruenerator/contracts';

/**
 * Joins sentences into as few speech requests as the server takes. Where every
 * request costs a slot of the daily quota, one request per sentence would use
 * up the day with two or three answers.
 */
export function joinForMeteredSpeech(sentences: string[]): string[] {
  const pieces: string[] = [];
  for (const sentence of sentences) {
    const last = pieces.at(-1);
    if (last && last.length + 1 + sentence.length <= SPEECH_MAX_CHUNK_CHARS) {
      pieces[pieces.length - 1] = `${last} ${sentence}`;
    } else {
      pieces.push(sentence);
    }
  }
  return pieces;
}
