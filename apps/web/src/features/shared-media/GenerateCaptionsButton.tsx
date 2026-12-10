import { announce, Button } from '@gruenerator/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import apiClient from '../../components/utils/apiClient';
import { type VideoStartState } from '../video/videoStartState';

/** A shared video as the `File` the subtitle flow starts from. */
export async function videoFileFromShare(shareToken: string, title?: string | null): Promise<File> {
  const response = await apiClient.get<Blob>(`/share/${shareToken}/download`, {
    responseType: 'blob',
  });
  const name = `${(title || 'video').replace(/[^a-zA-Z0-9_.-]/g, '_')}.mp4`;
  return new File([response.data as BlobPart], name, { type: 'video/mp4' });
}

interface GenerateCaptionsButtonProps {
  shareToken: string;
  /** Used for the file name handed to the subtitle tool. */
  title?: string | null;
}

/**
 * "Untertitel erzeugen" for a video without captions (WCAG 1.2.2). Starts the
 * existing subtitle flow (Simple Reel, `/studio/video`) with this video, the same
 * hand-off as a file picked on /video. Transcription costs money per video, so it
 * only ever runs from this explicit click, and callers show the button to the
 * owner only.
 */
export function GenerateCaptionsButton({ shareToken, title }: GenerateCaptionsButtonProps) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    setLoading(true);
    try {
      const state: VideoStartState = {
        videoStartFiles: [await videoFileFromShare(shareToken, title)],
      };
      void navigate('/studio/video', { state });
    } catch {
      const message = 'Das Video konnte nicht geladen werden. Bitte versuche es erneut.';
      setError(message);
      // The paragraph below mounts with its text; the app's announcer is what gets it read (#6266).
      announce(message, 'assertive');
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-xs">
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => void start()}
        disabled={loading}
      >
        {loading ? 'Video wird geladen …' : 'Untertitel erzeugen'}
      </Button>
      <p className="m-0 text-xs text-foreground-muted">
        Erstellt aus der Tonspur automatisch Untertitel im Simple Reel.
      </p>
      {error && <p className="m-0 text-sm text-[var(--error-red)]">{error}</p>}
    </div>
  );
}
