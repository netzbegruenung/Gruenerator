/**
 * Media Library module
 * Platform-agnostic unified media gallery for Grünerator apps
 */

// Types
export type {
  MediaType,
  MediaStatus,
  UploadSource,
  SortOrder,
  MediaItem,
  MediaImageMetadata,
  MediaFilters,
  MediaPagination,
  MediaUploadParams,
  MediaUploadResult,
  MediaUpdateParams,
  MediaPickerState,
  MediaPickerActions,
  OpenPickerOptions,
  MediaListResponse,
  MediaItemResponse,
  MediaUploadResponse,
  MediaUpdateResponse,
  MediaDeleteResponse,
} from './types.js';

// Constants
export {
  MEDIA_ENDPOINTS,
  SUPPORTED_IMAGE_TYPES,
  SUPPORTED_VIDEO_TYPES,
  SUPPORTED_AUDIO_TYPES,
  SUPPORTED_MIME_TYPES,
  SUPPORTED_MIME_LABEL,
  acceptForMediaType,
  MAX_FILE_SIZE,
  DEFAULT_PAGINATION,
  MEDIA_LIMITS,
  UPLOAD_SOURCE_LABELS,
  MEDIA_TYPE_LABELS,
} from './constants.js';

// API
export {
  getMediaLibrary,
  getMediaById,
  uploadMedia,
  updateMedia,
  deleteMedia,
  searchMedia,
  mediaApi,
} from './api/index.js';

// Provenance — which product made an image (Sharepic vs KI-Bild)
export {
  classifyLegacyImageType,
  isKiImage,
  type ContentOrigin,
  type DeclarableContentOrigin,
} from './contentOrigin.js';

// Gespeicherte Share-URL → ladbare Bild-URL
export {
  resolveStoredImageUrl,
  sharedMediaPreviewUrl,
  shareTokenFromDownloadUrl,
  shareTokenFromShareUrl,
  type SharedMediaPreviewOptions,
} from './shareUrl.js';

// Responsive thumbnail URL builder
export {
  buildSharedMediaSrcSet,
  shareCanvasPreviewUrl,
  shareThumbnailPreviewUrl,
  CANVAS_PREVIEW_WIDTH,
  DEFAULT_THUMBNAIL_WIDTHS,
  type SharedMediaSrcSet,
  type SharedMediaSrcSetOptions,
} from './srcset.js';

// Hooks
export { useMediaLibrary, MEDIA_LIBRARY_QUERY_KEY } from './hooks/useMediaLibrary.js';
export { useMediaUpload, type ResumableUpload } from './hooks/useMediaUpload.js';
export {
  useWorkplaceManifest,
  WORKPLACE_MANIFEST_QUERY_KEY,
} from './hooks/useWorkplaceManifest.js';

// Stores
export { useMediaPickerStore, useMediaPicker } from './stores/mediaPickerStore.js';

export { deleteTextDocument, LinkedArticleError } from './linkedArticle.js';

// Office entries of the Workplace library
export {
  isBoardEntry,
  isDeckEntry,
  officeBoardMeta,
  removeOfficeEntry,
  renameOfficeEntry,
  type OfficeEntry,
} from './officeEntries.js';

// „Deine Inhalte": the list and its card actions, the same for web and app
export {
  deleteMediathekItem,
  duplicateMediathekItem,
  fetchMediathekPage,
  MEDIATHEK_QUERY_KEY,
  mediathekQueryKey,
  renameMediathekItem,
  type EditableMediathekItem,
  type MediathekItemRef,
  type MediathekQuery,
} from './mediathek.js';

// Row actions of the sidebar's „Zuletzt"
export { canRenameRecent, deleteRecent, renameRecent, type RenamableRecent } from './recents.js';
