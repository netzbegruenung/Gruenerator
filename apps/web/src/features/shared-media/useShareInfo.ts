import { useQuery } from '@tanstack/react-query';

import apiClient from '../../components/utils/apiClient';
import { type VttSegment } from '../../utils/webVtt';

export interface ShareTransferFields {
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  isPasswordProtected: boolean;
  expiresAt: string | null;
  transferMessage: string | null;
  transferFiles: Array<{ name: string; size: number; mimeType: string }> | null;
}

export interface ShareData extends Partial<ShareTransferFields> {
  title: string;
  mediaType: 'video' | 'image' | 'transfer' | 'audio';
  sharerName: string;
  status: 'processing' | 'ready' | 'failed';
  downloadCount?: number;
  /** Transcript of a video made in the subtitler, for the caption track. */
  captions?: VttSegment[] | null;
  /** The asking session owns this video (only then is transcribing offered). */
  isOwner?: boolean;
}

interface ShareApiResponse {
  success: boolean;
  share?: ShareData;
}

/** Public share info of one medium (`GET /share/:token`), shared by the page and the library. */
export function useShareInfo(shareToken: string | undefined, enabled = true) {
  return useQuery<ShareData | null, Error>({
    queryKey: ['share', shareToken],
    queryFn: async () => {
      const response = await apiClient.get<ShareApiResponse>(`/share/${shareToken}`, {
        skipAuthRedirect: true,
      });
      return response.data.success ? (response.data.share ?? null) : null;
    },
    enabled: Boolean(shareToken) && enabled,
    retry: false,
    refetchInterval: (query) => (query.state.data?.status === 'processing' ? 5000 : false),
  });
}
