import { useEffect, useState } from 'react';

import { segmentsToVtt, type VttSegment } from '../utils/webVtt';

/**
 * Blob URL of a WebVTT file built from timed segments, for a `<track>`. Null
 * while there is no usable transcript, so callers render no track at all and
 * never an empty one. The URL is revoked on change and unmount.
 */
export function useCaptionsUrl(segments: readonly VttSegment[] | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const vtt = segments ? segmentsToVtt(segments) : null;
    if (!vtt) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Blob-URL ist externer Zustand, der mit segments synchron gehalten wird
      setUrl(null);
      return;
    }
    const blobUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    setUrl(blobUrl);
    return () => URL.revokeObjectURL(blobUrl);
  }, [segments]);
  return url;
}
