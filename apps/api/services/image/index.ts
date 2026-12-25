/**
 * Image Services - Barrel Export
 *
 * Centralized exports for all image-related services:
 * - ImageSelectionService: AI-powered image selection from the stock catalog
 * - UnsplashAttributionService: Unsplash image attribution parsing and formatting
 */

// Main service exports
export { default as ImageSelectionService } from './ImageSelectionService.js';
export {
  UnsplashAttributionService,
  unsplashAttributionService,
} from './UnsplashAttributionService.js';

// Unsplash attribution exports (backward compatibility)
export {
  parseFilename,
  formatPhotographerName,
  buildUnsplashUrls,
  getAttribution,
  enhanceWithAttribution,
} from './UnsplashAttributionService.js';

// Type exports
export type {
  ImageCatalogEntry,
  ImageCatalog,
  ImageSelectionOptions,
  ImageSelectionResult,
  ImageSelectionServiceStats,
  UnsplashParsedFilename,
  UnsplashUrls,
  UnsplashAttribution,
  ImageWithAttribution,
} from './types.js';
