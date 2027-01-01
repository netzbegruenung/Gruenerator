import * as tus from 'tus-js-client';

import apiClient from '../components/utils/apiClient';
import { uploadMediaType } from '../features/transkription/utils/mediaType';

import { getTusAuthOptions } from './tusAuth';

const TUS_UPLOAD_ENDPOINT = `${apiClient.defaults.baseURL}/audio/upload`;

/** Messages a person can act on, keyed by the HTTP status that caused them. */
export function describeHttpFailure(status: number, step: 'upload' | 'start'): string {
  if (status === 401 || status === 403) {
    return 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an und versuche es erneut.';
  }
  if (status === 413) {
    return 'Die Datei ist zu groß für den Server. Wandle Audiodateien vorher in MP3 oder M4A um.';
  }
  if (status === 429) {
    return 'Du hast gerade zu viele Transkriptionen gestartet. Bitte warte ein paar Minuten.';
  }
  return step === 'upload'
    ? `Der Server hat den Upload abgelehnt (Fehler ${status}). Bitte versuche es später erneut.`
    : `Die Transkription konnte nicht gestartet werden (Fehler ${status}). Bitte versuche es später erneut.`;
}

function describeTusFailure(err: Error): string {
  const status = err instanceof tus.DetailedError ? err.originalResponse?.getStatus() : undefined;
  if (status) return describeHttpFailure(status, 'upload');
  return 'Der Upload ist abgebrochen, vermutlich wegen der Internetverbindung. Bitte prüfe die Verbindung und versuche es erneut.';
}

/** `/api/audio/upload` is behind requireAuth — see `getTusAuthOptions`. */
export async function uploadAudio(
  file: File,
  onProgress: (percent: number) => void,
  signal: AbortSignal
): Promise<string> {
  const authOptions = await getTusAuthOptions();

  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: TUS_UPLOAD_ENDPOINT,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      chunkSize: 5 * 1024 * 1024,
      metadata: { filename: file.name, filetype: uploadMediaType(file) },
      ...authOptions,
      onError: (err) => reject(new Error(describeTusFailure(err))),
      onProgress: (bytesUploaded, bytesTotal) => {
        onProgress(Math.round((bytesUploaded / bytesTotal) * 100));
      },
      onSuccess: () => {
        const uploadId = upload.url?.split('/').pop() ?? '';
        resolve(uploadId);
      },
    });

    signal.addEventListener('abort', () => {
      void upload.abort();
      reject(new DOMException('Upload aborted', 'AbortError'));
    });

    upload.start();
  });
}
