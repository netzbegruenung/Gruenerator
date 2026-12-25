/**
 * Type definitions for Subtitler Routes
 */

// ============================================================================
// Data Types
// ============================================================================

export interface VideoOriginalFormat {
  codec?: string | undefined;
  audioCodec?: string | null | undefined;
  audioBitrate?: number | null | undefined;
  videoBitrate?: number | null | undefined;
  pixelFormat?: string | undefined;
  profile?: string | undefined;
  level?: number | undefined;
}

export interface VideoMetadata {
  width: number;
  height: number;
  duration?: string | number | undefined;
  fps?: number | undefined;
  /** @deprecated use originalFormat.codec instead */
  codec?: string | undefined;
  /** @deprecated use originalFormat.audioBitrate instead */
  bitrate?: number | undefined;
  rotation?: string | undefined;
  displayAspectRatio?: string | undefined;
  sampleAspectRatio?: string | undefined;
  originalFormat?: VideoOriginalFormat | undefined;
  /** Joined from several uploads (/video): the length of each part in seconds, in order. */
  parts?: number[] | undefined;
}
