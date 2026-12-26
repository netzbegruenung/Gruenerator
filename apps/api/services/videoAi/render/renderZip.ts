/** "Alles als ZIP": video, cover and post texts, streamed so the video never sits in memory. */
import { createReadStream } from 'node:fs';

import {
  VIDEO_AI_POST_PLATFORM_LABELS,
  type VideoAiPostTexts,
  videoAiPostPlatformSchema,
} from '@gruenerator/contracts';
import { Zip, ZipPassThrough } from 'fflate';

export type ZipEntry = { name: string } & ({ path: string } | { text: string });

/** Stored, not compressed: an MP4 does not get smaller. */
export async function* zipChunks(entries: readonly ZipEntry[]): AsyncGenerator<Uint8Array> {
  let ready: Uint8Array[] = [];
  const take = () => {
    const chunks = ready;
    ready = [];
    return chunks;
  };
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    ready.push(chunk);
  });
  for (const entry of entries) {
    const file = new ZipPassThrough(entry.name);
    zip.add(file);
    if ('text' in entry) {
      file.push(new TextEncoder().encode(entry.text), true);
    } else {
      for await (const chunk of createReadStream(entry.path)) {
        file.push(chunk as Buffer);
        yield* take();
      }
      file.push(new Uint8Array(0), true);
    }
    yield* take();
  }
  zip.end();
  yield* take();
}

export const postTextsFile = (texts: VideoAiPostTexts): string =>
  videoAiPostPlatformSchema.options
    .filter((p) => texts[p])
    .map((p) => `${VIDEO_AI_POST_PLATFORM_LABELS[p]}\n\n${texts[p]}\n`)
    .join('\n----------\n\n');
