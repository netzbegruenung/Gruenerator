/**
 * Shared type definitions for image services
 */

// ============================================================================
// ImageSelectionService Types
// ============================================================================

export interface ImageCatalogEntry {
  filename: string;
  category: string;
  tags: string[];
  alt_text: string;
  [key: string]: unknown;
}

export interface ImageCatalog {
  images: ImageCatalogEntry[];
  [key: string]: unknown;
}

export interface ImageSelectionOptions {
  sharepicType?: string | undefined;
  maxCandidates?: number | undefined;
  excludeFilenames?: readonly string[] | undefined;
  excludeTags?: readonly string[] | undefined;
}

export interface ImageSelectionResult {
  selectedImage: ImageCatalogEntry;
  confidence: number;
  reasoning: string;
  alternatives: ImageCatalogEntry[];
  metadata: {
    totalImages: number;
    candidatesFound: number;
    themes: string[];
    keywords: string[];
    processingMethod: string;
  };
}

export interface ImageSelectionServiceStats {
  serviceName: string;
  method: string;
  initialized: boolean;
}

// ============================================================================
// UnsplashAttribution Types
// ============================================================================

export interface UnsplashParsedFilename {
  photographerSlug: string;
  photoId: string;
}

export interface UnsplashUrls {
  profileUrl: string;
  photoUrl: string;
}

export interface UnsplashAttribution {
  photographer: string;
  photographerSlug: string;
  photoId: string;
  profileUrl: string;
  photoUrl: string;
  license: string;
  downloadLocation?: string | undefined;
  /** Without the `@`; only live API results carry it. */
  instagramUsername?: string;
}

export interface ImageWithAttribution {
  filename: string;
  path: string;
  attribution: UnsplashAttribution | { photographer: string; license: string };
  [key: string]: unknown;
}
