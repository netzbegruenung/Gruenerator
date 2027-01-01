export type ImageFormat = 'png' | 'webp';

export interface ImageOptimizationOptions {
  format?: ImageFormat | undefined;
  quality?: number | undefined;
  compressionLevel?: number | undefined;
}
