// Every contract the lazy client in contractsClient.ts can serve. This module is
// only reached through `import('./contractsRegistry.js')`, so it and every
// contract that no boot-path module imports by name land in one lazy chunk.
// Do NOT replace it with `import('@gruenerator/contracts')`: the barrel is also
// imported statically, and a namespace import of it keeps every export, which
// pulled all contracts back into the entry closure (#5891). A missing entry
// fails tsc: contractsClient.ts types CONTRACTS as a Pick over NAMESPACES.
import {
  adminContentSyncContract,
  adminWrappedContract,
  earlyAccessContract,
  adminOffboardingContract,
  adminReportsContract,
  adminRenderBenchmarkContract,
  adminServerMemoryContract,
  adminSharepicQualityContract,
  adminStatsContract,
  adminSupportContract,
  adminVorlagenContract,
  agentVisibilityContract,
  antragsgruenSitesContract,
  appReleaseContract,
  boardActivityContract,
  boardAgentContract,
  boardAttachmentsContract,
  boardCardDocumentsContract,
  boardCommentsContract,
  boardSchedulesContract,
  boardSubscriptionsContract,
  boardsContract,
  briefingContract,
  startSuggestionsContract,
  friendsContract,
  mailInboxContract,
  pushContract,
  bundestagQaContract,
  canvasContract,
  chatThreadSharingContract,
  chatToolApprovalsContract,
  chunkInspectorContract,
  connectionsContract,
  connectorTestContract,
  contentContract,
  contentReportContract,
  docSnapshotsContract,
  docsContract,
  documentsContract,
  emailContract,
  entityCommentsContract,
  entityReactionsContract,
  explainablesContract,
  exportsContract,
  feedbackContract,
  sharepicMailContract,
  newsletterContract,
  globalSearchContract,
  groupsContract,
  imageEditContract,
  imageModelPreferenceContract,
  imagePickerContract,
  instanceAdminOverviewContract,
  itemUsageContract,
  landesverbandAdminContract,
  letterheadsContract,
  lvAdminAssignmentContract,
  marketplaceContract,
  mcpServersContract,
  mediaImportContract,
  memoryContract,
  privacyContract,
  modelPreferencesContract,
  monitorContract,
  wrappedContract,
  notebookCollectionsContract,
  notebookContract,
  notebookSharingContract,
  notebookWordpressContract,
  notificationsContract,
  nuudelPollsContract,
  parteitageAdminContract,
  parteitageContract,
  pdfEditorContract,
  podcastsContract,
  meetingsContract,
  calendarContract,
  presentationsContract,
  promptsContract,
  publicBoardsContract,
  publicExplainablesContract,
  schedulePollsContract,
  publicSchedulePollsContract,
  recentActivityContract,
  recentValuesContract,
  recurringTasksContract,
  reisekostenContract,
  researchContract,
  sharedTemplateContract,
  sharepicCreatorContract,
  sharepicVorlagenContract,
  sharesReadContract,
  sheetsContract,
  siteBlogContract,
  chatbotsContract,
  unsplashContract,
  sitesContract,
  skillPromptContract,
  skillVisibilityContract,
  speechContract,
  studioAssetsContract,
  subtitlerContract,
  supportContract,
  tableRepairContract,
  templateInteractionsContract,
  texteContract,
  threadsContract,
  translationContract,
  transparencyContract,
  trashContract,
  treesContract,
  userAgentsContract,
  userAgentsSharingContract,
  userLibraryContract,
  userProfileContract,
  userTemplatesContract,
  userTextFormsContract,
  userUsageContract,
  userWebsitesContract,
  videoAiContract,
  videoProjectsContract,
  wolkePendingContract,
  workplaceContract,
} from '@gruenerator/contracts';

import type * as ContractsModule from '@gruenerator/contracts';

// Explicit type: the inferred object type is too large for declaration emit.
export type ContractRegistryName =
  | 'adminContentSyncContract'
  | 'adminWrappedContract'
  | 'earlyAccessContract'
  | 'adminOffboardingContract'
  | 'adminReportsContract'
  | 'adminRenderBenchmarkContract'
  | 'adminServerMemoryContract'
  | 'adminSharepicQualityContract'
  | 'adminStatsContract'
  | 'adminSupportContract'
  | 'adminVorlagenContract'
  | 'agentVisibilityContract'
  | 'antragsgruenSitesContract'
  | 'appReleaseContract'
  | 'boardActivityContract'
  | 'boardAgentContract'
  | 'boardAttachmentsContract'
  | 'boardCardDocumentsContract'
  | 'boardCommentsContract'
  | 'boardSchedulesContract'
  | 'boardSubscriptionsContract'
  | 'boardsContract'
  | 'briefingContract'
  | 'startSuggestionsContract'
  | 'friendsContract'
  | 'mailInboxContract'
  | 'pushContract'
  | 'bundestagQaContract'
  | 'canvasContract'
  | 'chatThreadSharingContract'
  | 'chatToolApprovalsContract'
  | 'chunkInspectorContract'
  | 'connectionsContract'
  | 'connectorTestContract'
  | 'contentContract'
  | 'contentReportContract'
  | 'docSnapshotsContract'
  | 'docsContract'
  | 'documentsContract'
  | 'emailContract'
  | 'entityCommentsContract'
  | 'entityReactionsContract'
  | 'explainablesContract'
  | 'exportsContract'
  | 'feedbackContract'
  | 'sharepicMailContract'
  | 'newsletterContract'
  | 'globalSearchContract'
  | 'groupsContract'
  | 'imageEditContract'
  | 'imageModelPreferenceContract'
  | 'imagePickerContract'
  | 'instanceAdminOverviewContract'
  | 'itemUsageContract'
  | 'landesverbandAdminContract'
  | 'letterheadsContract'
  | 'lvAdminAssignmentContract'
  | 'marketplaceContract'
  | 'mcpServersContract'
  | 'mediaImportContract'
  | 'memoryContract'
  | 'privacyContract'
  | 'modelPreferencesContract'
  | 'monitorContract'
  | 'wrappedContract'
  | 'notebookCollectionsContract'
  | 'notebookContract'
  | 'notebookSharingContract'
  | 'notebookWordpressContract'
  | 'notificationsContract'
  | 'nuudelPollsContract'
  | 'parteitageAdminContract'
  | 'parteitageContract'
  | 'pdfEditorContract'
  | 'podcastsContract'
  | 'meetingsContract'
  | 'calendarContract'
  | 'presentationsContract'
  | 'promptsContract'
  | 'publicBoardsContract'
  | 'publicExplainablesContract'
  | 'schedulePollsContract'
  | 'publicSchedulePollsContract'
  | 'recentActivityContract'
  | 'recentValuesContract'
  | 'recurringTasksContract'
  | 'reisekostenContract'
  | 'researchContract'
  | 'sharedTemplateContract'
  | 'sharepicCreatorContract'
  | 'sharepicVorlagenContract'
  | 'sharesReadContract'
  | 'sheetsContract'
  | 'siteBlogContract'
  | 'chatbotsContract'
  | 'unsplashContract'
  | 'sitesContract'
  | 'skillPromptContract'
  | 'skillVisibilityContract'
  | 'speechContract'
  | 'studioAssetsContract'
  | 'subtitlerContract'
  | 'supportContract'
  | 'tableRepairContract'
  | 'templateInteractionsContract'
  | 'texteContract'
  | 'threadsContract'
  | 'translationContract'
  | 'transparencyContract'
  | 'trashContract'
  | 'treesContract'
  | 'userAgentsContract'
  | 'userAgentsSharingContract'
  | 'userLibraryContract'
  | 'userProfileContract'
  | 'userTemplatesContract'
  | 'userTextFormsContract'
  | 'userUsageContract'
  | 'userWebsitesContract'
  | 'videoAiContract'
  | 'videoProjectsContract'
  | 'wolkePendingContract'
  | 'workplaceContract';

// The ts-rest runtime brings all of zod along, so it loads with the contracts
// and not with contractsClient.ts, which every page starts with.
export { initClient, isZodType } from '@ts-rest/core';

export const CONTRACTS: Pick<typeof ContractsModule, ContractRegistryName> = {
  adminContentSyncContract,
  adminWrappedContract,
  earlyAccessContract,
  adminOffboardingContract,
  adminReportsContract,
  adminRenderBenchmarkContract,
  adminServerMemoryContract,
  adminSharepicQualityContract,
  adminStatsContract,
  adminSupportContract,
  adminVorlagenContract,
  agentVisibilityContract,
  antragsgruenSitesContract,
  appReleaseContract,
  boardActivityContract,
  boardAgentContract,
  boardAttachmentsContract,
  boardCardDocumentsContract,
  boardCommentsContract,
  boardSchedulesContract,
  boardSubscriptionsContract,
  boardsContract,
  briefingContract,
  startSuggestionsContract,
  friendsContract,
  mailInboxContract,
  pushContract,
  bundestagQaContract,
  canvasContract,
  chatThreadSharingContract,
  chatToolApprovalsContract,
  chunkInspectorContract,
  connectionsContract,
  connectorTestContract,
  contentContract,
  contentReportContract,
  docSnapshotsContract,
  docsContract,
  documentsContract,
  emailContract,
  entityCommentsContract,
  entityReactionsContract,
  explainablesContract,
  exportsContract,
  feedbackContract,
  sharepicMailContract,
  newsletterContract,
  globalSearchContract,
  groupsContract,
  imageEditContract,
  imageModelPreferenceContract,
  imagePickerContract,
  instanceAdminOverviewContract,
  itemUsageContract,
  landesverbandAdminContract,
  letterheadsContract,
  lvAdminAssignmentContract,
  marketplaceContract,
  mcpServersContract,
  mediaImportContract,
  memoryContract,
  privacyContract,
  modelPreferencesContract,
  monitorContract,
  wrappedContract,
  notebookCollectionsContract,
  notebookContract,
  notebookSharingContract,
  notebookWordpressContract,
  notificationsContract,
  nuudelPollsContract,
  parteitageAdminContract,
  parteitageContract,
  pdfEditorContract,
  podcastsContract,
  meetingsContract,
  calendarContract,
  presentationsContract,
  promptsContract,
  publicBoardsContract,
  publicExplainablesContract,
  schedulePollsContract,
  publicSchedulePollsContract,
  recentActivityContract,
  recentValuesContract,
  recurringTasksContract,
  reisekostenContract,
  researchContract,
  sharedTemplateContract,
  sharepicCreatorContract,
  sharepicVorlagenContract,
  sharesReadContract,
  sheetsContract,
  siteBlogContract,
  chatbotsContract,
  unsplashContract,
  sitesContract,
  skillPromptContract,
  skillVisibilityContract,
  speechContract,
  studioAssetsContract,
  subtitlerContract,
  supportContract,
  tableRepairContract,
  templateInteractionsContract,
  texteContract,
  threadsContract,
  translationContract,
  transparencyContract,
  trashContract,
  treesContract,
  userAgentsContract,
  userAgentsSharingContract,
  userLibraryContract,
  userProfileContract,
  userTemplatesContract,
  userTextFormsContract,
  userUsageContract,
  userWebsitesContract,
  videoAiContract,
  videoProjectsContract,
  wolkePendingContract,
  workplaceContract,
};
