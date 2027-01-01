// Types
export type {
  ShareLink,
  WolkeFileItem,
  ConnectionTestResult,
  ConnectionErrorCode,
  ShareLinkValidationResult,
  ParsedShareLink,
  SharedWithMeLink,
  LinkGroupShare,
} from './types';

// API client
export {
  fetchShareLinks,
  addShareLink,
  deleteShareLink,
  restoreShareLink,
  renewShareLink,
  renameShareLink,
  testConnection,
  updateShareLinkPassword,
  setShareLinkMcpEnabled,
  setShareLinkWriteEnabled,
  browseFolder,
  fetchSharedWithMe,
  fetchLinkGroupShares,
  shareLinkWithGroup,
  unshareLinkFromGroup,
} from './api/wolkeApiClient';
export type { ConnectionTestTarget } from './api/wolkeApiClient';

// Validation & utilities
export {
  validateShareLink,
  parseShareLink,
  generateDisplayName,
  generateDisplayUrl,
} from './lib/validation';
export { getFileIcon, buildNextcloudFileUrl, sortFoldersFirst } from './lib/fileUtils';
export { CONNECTION_ERROR_MESSAGES, connectionErrorMessage } from './lib/connectionErrors';

// React Query hooks
export {
  wolkeKeys,
  useShareLinks,
  useWolkeBrowse,
  useAddShareLink,
  useShareLinkStatus,
  useShareLinkCheck,
  useDeleteShareLink,
  useRestoreShareLink,
  useRenewShareLink,
  useRenameShareLink,
  useTestConnection,
  useUpdateShareLinkPassword,
  useSetShareLinkMcpEnabled,
  useSetShareLinkWriteEnabled,
  useSharedWithMeLinks,
  useLinkGroupShares,
  useShareLinkWithGroup,
  useUnshareLinkFromGroup,
} from './hooks/useWolke';
