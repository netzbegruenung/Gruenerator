import { type ConventionSpeechPublic } from '@gruenerator/contracts';
import { File, Paths } from 'expo-file-system';

import { apiMediaSource } from '../../services/apiMedia';
import { shareLocalFile } from '../../services/share';

/**
 * Lädt das Original-Reel und öffnet das Teilen-Menü. Immer `reelUrl`, nie die
 * Vorschau: wer teilt oder speichert, braucht die volle Qualität.
 */
export async function shareSpeechVideo(
  speech: Pick<ConventionSpeechPublic, 'slug' | 'reelUrl'>,
  token: string | null
): Promise<void> {
  const source = apiMediaSource(speech.reelUrl, token);
  const file = await File.downloadFileAsync(
    source.uri,
    new File(Paths.cache, `${speech.slug}.mp4`),
    {
      idempotent: true,
      ...(source.headers ? { headers: source.headers } : {}),
    }
  );
  await shareLocalFile(file.uri, 'video/mp4', 'Rede teilen');
}
