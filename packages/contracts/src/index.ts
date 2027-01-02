/**
 * @gruenerator/contracts
 *
 * Single source of truth for API contracts between the Express backend
 * and React/React Native frontends. Built on ts-rest + Zod.
 *
 * Usage:
 *   import { threadsContract, recentValuesContract } from '@gruenerator/contracts';
 *
 * The schemas (Zod) are also exported for direct reuse in backend route handlers
 * and frontend form validation.
 */

// ── ts-rest core utilities re-exported for frontend client construction ─────
// Frontends import `initClient` from here instead of taking a direct
// `@ts-rest/core` dependency. The contracts package already has it.
export { initClient, type ClientInferRequest, type ClientInferResponses } from '@ts-rest/core';

// ── Contracts ───────────────────────────────────────────────────────────────
export {
  threadsContract,
  chatThreadSharingContract,
  exportsContract,
  recentValuesContract,
  recentActivityContract,
  workplaceContract,
  contentContract,
  trashContract,
  itemUsageContract,
  userLibraryContract,
  userUsageContract,
  treesContract,
  transparencyContract,
  globalSearchContract,
  researchContract,
  chatGraphContract,
  searchGraphContract,
  boardsContract,
  sheetsContract,
  presentationsContract,
  boardCommentsContract,
  entityReactionsContract,
  agentCommentsContract,
  templateCommentsContract,
  entityCommentsContract,
  boardAgentContract,
  boardActivityContract,
  boardSubscriptionsContract,
  boardSchedulesContract,
  boardAttachmentsContract,
  boardCardDocumentsContract,
  publicBoardsContract,
  explainablesContract,
  publicExplainablesContract,
  schedulePollsContract,
  publicSchedulePollsContract,
  podcastsContract,
  meetingsContract,
  calendarContract,
  pdfEditorContract,
  videoAiContract,
  sharesContract,
  sharesReadContract,
  userProfileContract,
  notebookContract,
  notebookCollectionsContract,
  wolkePendingContract,
  notebookWordpressContract,
  userWebsitesContract,
  antragsgruenSitesContract,
  nuudelPollsContract,
  letterheadsContract,
  notebookSharingContract,
  docsContract,
  docSnapshotsContract,
  documentsContract,
  subtitlerContract,
  voiceContract,
  speechContract,
  imagePickerContract,
  sharepicContract,
  unsplashContract,
  notificationsContract,
  memoryContract,
  privacyContract,
  emailContract,
  feedbackContract,
  sharepicMailContract,
  newsletterContract,
  contentReportContract,
  adminReportsContract,
  adminRenderBenchmarkContract,
  adminServerMemoryContract,
  adminSharepicQualityContract,
  supportContract,
  adminSupportContract,
  adminContentSyncContract,
  adminOffboardingContract,
  modelPreferencesContract,
  imageModelPreferenceContract,
  mcpServersContract,
  chatToolApprovalsContract,
  appReleaseContract,
  imageEditContract,
  sharepicCreatorContract,
  sharepicVorlagenContract,
  adminVorlagenContract,
  userTemplatesContract,
  sharedTemplateContract,
  templateInteractionsContract,
  studioAssetsContract,
  mediaImportContract,
  parteitageContract,
  parteitageAdminContract,
  marketplaceContract,
  userAgentsContract,
  userAgentsSharingContract,
  userTextFormsContract,
  skillPromptContract,
  agentVisibilityContract,
  chunkInspectorContract,
  tableRepairContract,
  bundestagQaContract,
  connectorTestContract,
  connectionsContract,
  skillVisibilityContract,
  instanceAdminOverviewContract,
  adminStatsContract,
  translationContract,
  lvAdminAssignmentContract,
  landesverbandAdminContract,
  recurringTasksContract,
  briefingContract,
  pushContract,
  startSuggestionsContract,
  friendsContract,
  canvasContract,
  videoProjectsContract,
  videoRenderContract,
  groupsContract,
  contentSyncContract,
  monitorContract,
  wrappedContract,
  adminWrappedContract,
  earlyAccessContract,
  mailInboxContract,
  sitesContract,
  siteBlogContract,
  chatbotsContract,
  texteContract,
  reisekostenContract,
  promptsContract,
} from './contracts/index.js';

// ── Schemas (Zod) ───────────────────────────────────────────────────────────
export * from './slug.js';
// Constants and helpers without zod. They live apart from the schemas so that
// importing one of them does not pull zod into the web's boot path (#5891).
export * from './aiConsent.js';
export * from './brandFontFaces.js';
export * from './chatIntentIds.js';
export * from './marketplaceIds.js';
export * from './notebookAnswerModes.js';
export * from './notebookIndexingState.js';
export * from './schemas/roleRef.js';
export * from './schemas/threads.js';
export * from './schemas/chatThreadSharing.js';
export * from './schemas/explainables.js';
export * from './schemas/schedulePolls.js';
export * from './schemas/podcasts.js';
export * from './schemas/meetings.js';
export * from './schemas/meetingReview.js';
export * from './schemas/calendar.js';
export * from './schemas/artifactPanelMessages.js';
export * from './schemas/videoAi.js';
export * from './schemas/studioAssets.js';
export * from './schemas/mediaImport.js';
export * from './schemas/parteitage.js';
export * from './schemas/marketplace.js';
export * from './schemas/textForm.js';
export * from './schemas/exports.js';
export * from './schemas/recentValues.js';
export * from './schemas/recentActivity.js';
export * from './schemas/workplace.js';
export * from './schemas/content.js';
export * from './schemas/trash.js';
export * from './schemas/itemUsage.js';
export * from './schemas/userLibrary.js';
export * from './schemas/userUsage.js';
export * from './schemas/trees.js';
export * from './schemas/transparency.js';
export * from './schemas/globalSearch.js';
export * from './schemas/research.js';
export * from './schemas/chatGraph.js';
export * from './schemas/searchGraph.js';
export * from './schemas/chatStreamEvents.js';
export * from './schemas/mcpElicitation.js';
export * from './schemas/computerUse.js';
export * from './schemas/chatVisualBlocks.js';
export * from './schemas/chunkInspector.js';
export * from './schemas/tableRepair.js';
export * from './schemas/bundestagQa.js';
export * from './schemas/landtagQa.js';
export * from './schemas/connectorTest.js';
export * from './schemas/connections.js';
export * from './schemas/jobErrors.js';
export * from './schemas/socialPost.js';
export * from './schemas/bundestag.js';
export * from './schemas/bahn.js';
export * from './schemas/boardFlow.js';
export * from './schemas/boards.js';
export * from './schemas/boardOps.js';
export * from './schemas/sheets.js';
export * from './schemas/presentations.js';
export * from './schemas/boardComments.js';
export * from './schemas/entityReactions.js';
export * from './schemas/agentComments.js';
export * from './schemas/templateComments.js';
export * from './schemas/entityLikes.js';
export * from './schemas/entityComments.js';
export * from './schemas/boardActivity.js';
export * from './schemas/boardSubscriptions.js';
export * from './schemas/boardSchedules.js';
export * from './schemas/boardAttachments.js';
export * from './schemas/boardCardDocuments.js';
export * from './schemas/shares.js';
export * from './schemas/userProfile.js';
export * from './schemas/notebook.js';
export * from './schemas/notebookDepth.js';
export * from './schemas/notebookAnswerMode.js';
export * from './schemas/notebookSourceTier.js';
export * from './schemas/notebookCollections.js';
export * from './schemas/wolkePending.js';
export * from './schemas/notebookWordpress.js';
export * from './schemas/userWebsite.js';
export * from './schemas/antragsgruenSites.js';
export * from './schemas/nuudelPolls.js';
export * from './schemas/letterhead.js';
export * from './schemas/notebookSharing.js';
export * from './schemas/docs.js';
export * from './schemas/docSnapshots.js';
export * from './schemas/documents.js';
export * from './schemas/subtitler.js';
export * from './schemas/voice.js';
export * from './schemas/voiceLimits.js';
export * from './schemas/speech.js';
export * from './schemas/imagePicker.js';
export * from './schemas/sharepic.js';
export * from './schemas/unsplash.js';
export * from './schemas/notifications.js';
export * from './schemas/memory.js';
export * from './schemas/privacy.js';
export * from './schemas/email.js';
export * from './schemas/feedback.js';
export * from './schemas/sharepicMail.js';
export * from './schemas/newsletter.js';
export * from './schemas/contentReport.js';
export * from './schemas/adminReports.js';
export * from './schemas/adminRenderBenchmark.js';
export * from './schemas/adminServerMemory.js';
export * from './schemas/adminSharepicQuality.js';
export * from './schemas/support.js';
export * from './schemas/adminContentSync.js';
export * from './schemas/adminOffboarding.js';
export * from './schemas/translation.js';
export * from './schemas/modelPreferences.js';
export * from './schemas/imageModelPreference.js';
export * from './schemas/mcpServers.js';
export * from './schemas/chatToolApprovals.js';
export * from './schemas/appRelease.js';
export * from './schemas/flux3Boxes.js';
export * from './schemas/imageEdit.js';
export * from './schemas/canvasRender.js';
export * from './schemas/sharepicCreator.js';
export * from './schemas/sharepicHandMarks.js';
export * from './schemas/sharepicVorlagen.js';
export * from './schemas/wideFormats.js';
export * from './schemas/brandFonts.js';
export * from './schemas/printCreator.js';
export * from './schemas/adminVorlagen.js';
export * from './schemas/userTemplates.js';
export * from './schemas/sharedTemplate.js';
export * from './schemas/templateInteractions.js';
export * from './schemas/userAgents.js';
export * from './schemas/userAgentsSharing.js';
export * from './schemas/recurringTasks.js';
export * from './schemas/briefing.js';
export * from './schemas/push.js';
export * from './schemas/startSuggestions.js';
export * from './schemas/friends.js';
export * from './schemas/canvasAi.js';
export * from './schemas/canvas.js';
export * from './schemas/videoProjects.js';
export * from './schemas/videoRender.js';
export * from './schemas/canvasTemplateDescriptors.js';
export * from './schemas/canvasTemplateFields.js';
export * from './schemas/sliderDeck.js';
export * from './schemas/skill.js';
export * from './schemas/agent.js';
export * from './schemas/groups.js';
export * from './schemas/contentSync.js';
export * from './schemas/monitor.js';
export * from './schemas/wrapped.js';
export * from './schemas/earlyAccess.js';
export * from './schemas/mailInbox.js';
export * from './schemas/siteDraft.js';
export * from './schemas/siteOps.js';
export * from './schemas/sites.js';
export * from './schemas/siteFormat.js';
export * from './schemas/siteFormProposal.js';
export * from './schemas/siteFormatContent.js';
export * from './schemas/siteBlog.js';
export * from './collabEvents.js';
export * from './schemas/siteDomains.js';
export * from './schemas/siteChatbot.js';
export * from './schemas/siteDomainOrders.js';
export * from './schemas/siteLanguages.js';
export * from './schemas/siteClaim.js';
export * from './schemas/siteGeneration.js';
export * from './schemas/siteGenerated.js';
export * from './schemas/siteDesign.js';
export * from './schemas/siteHead.js';
export * from './schemas/siteSocialLink.js';
export * from './schemas/texte.js';
export * from './schemas/richtext.js';
export * from './schemas/reisekosten.js';

// Sheets (Univer) collab schema + pure formatting helpers — Univer-free, shared
// by the editor package and the API.
export * from './sheetsYdoc.js';

// Presentations (reveal.js) collab schema + pure formatting helpers —
// reveal-free, shared by the editor package and the API.
export * from './presentationsYdoc.js';
export * from './canvasHostKeys.js';
export * from './collabAuth.js';
export * from './presentationBrand.js';

export * from './schemas/scanner.js';
export * from './schemas/prompts.js';
export * from './schemas/landesverbaende.js';
export * from './schemas/lvAdminAssignment.js';
export * from './schemas/instanceAdminOverview.js';
export * from './schemas/adminStats.js';
export * from './schemas/vorlagenNutzung.js';
export * from './schemas/adminEnergy.js';
export * from './schemas/landesverbandAdmin.js';

// Canvas-Textlayout: Umbruch, Aufzählungsmarker, hängender Einzug und
// Inline-Auszeichnung (Markdown-lite). DOM-frei, damit Client-Vorschau,
// Server-Export und der tiptap-Editor dieselbe Logik fahren.
export * from './text/listLayout.js';
export * from './text/inlineMarks.js';
export * from './text/handMarks.js';
export * from './text/canvasRichText.js';
export * from './text/truncation.js';

// Media-, Sticker- und Leinwand-Bausteine ohne Netz und ohne Store. Hier statt
// in @gruenerator/shared, damit der Canvas-Editor sie lesen kann, ohne shared
// zu importieren; shared exportiert dieselben Namen weiter.
export * from './media/mediaItem.js';
export * from './media/shareUrl.js';
export * from './media/srcset.js';
export * from './media/dataUrl.js';
export * from './media/aiMarker.js';
export * from './media/stockImages.js';
export * from './stickers/catalog.js';
export * from './stickers/profilbildAssets.js';
export * from './stickers/savedProfilbildSticker.js';
export * from './canvasPalette.js';
export * from './studioAssets/labels.js';
export * from './schemas/pdfEditor.js';
