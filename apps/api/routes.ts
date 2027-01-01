/**
 * API Routes Configuration
 * Central routing setup for all API endpoints
 */

import { isAllowed } from '@gruenerator/shared/products';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import { env } from './config/env.js';
import { CURRENT_PRODUCT } from './config/product.js';
import { requireAdminToken } from './middleware/adminTokenMiddleware.js';
import { requireApiKey } from './middleware/apiKeyMiddleware.js';
import { apiKeyRateLimit } from './middleware/apiKeyRateLimitMiddleware.js';
import authMiddleware from './middleware/authMiddleware.js';
import { createAiMeter } from './middleware/dailyAiQuota.js';
import { jsonBody } from './middleware/jsonBody.js';
import { rateLimitMiddleware } from './middleware/rateLimitMiddleware.js';
import { requireAiConsent } from './middleware/requireAiConsent.js';
import { requireInstanceAdminMiddleware } from './middleware/requireInstanceAdminMiddleware.js';
import { mountAdminContentSyncContractRouter } from './routes/admin/adminContentSyncContractRouter.js';
import { mountAdminOffboardingContractRouter } from './routes/admin/adminOffboardingContractRouter.js';
import { mountAdminRenderBenchmarkContractRouter } from './routes/admin/adminRenderBenchmarkContractRouter.js';
import { mountAdminReportsContractRouter } from './routes/admin/adminReportsContractRouter.js';
import { mountAdminServerMemoryContractRouter } from './routes/admin/adminServerMemoryContractRouter.js';
import { mountAdminSharepicQualityContractRouter } from './routes/admin/adminSharepicQualityContractRouter.js';
import { mountAdminStatsContractRouter } from './routes/admin/adminStatsContractRouter.js';
import { mountAdminSupportContractRouter } from './routes/admin/adminSupportContractRouter.js';
import { mountAdminWrappedContractRouter } from './routes/admin/adminWrappedContractRouter.js';
import { mountChunkInspectorContractRouter } from './routes/admin/chunkInspectorContractRouter.js';
import { mountConnectorTestContractRouter } from './routes/admin/connectorTestContractRouter.js';
import { mountInstanceAdminOverviewContractRouter } from './routes/admin/instanceAdminOverviewContractRouter.js';
import { mountLandesverbandAdminContractRouter } from './routes/admin/landesverbandAdminContractRouter.js';
import { mountLvAdminAssignmentContractRouter } from './routes/admin/lvAdminAssignmentContractRouter.js';
import { mountTableRepairContractRouter } from './routes/admin/tableRepairContractRouter.js';
import { mountAgentVisibilityContractRouter } from './routes/agents/agentVisibilityContractRouter.js';
import { mountAppReleaseContractRouter } from './routes/app/appReleaseContractRouter.js';
import { mountAgentCommentsContractRouter } from './routes/auth/agentComments/agentCommentsContractRouter.js';
import { mountEntityCommentsContractRouter } from './routes/auth/entityComments/entityCommentsContractRouter.js';
import { mountGroupsContractRouter } from './routes/auth/groups/groupsContract/index.js';
import { mountImageModelPreferenceContractRouter } from './routes/auth/imageModelPreferenceContractRouter.js';
import authInitRouter from './routes/auth/initController.js';
import { mountModelPreferencesContractRouter } from './routes/auth/modelPreferencesContractRouter.js';
import { mountPromptsContractRouter } from './routes/auth/promptsContractRouter.js';
import { mountEntityReactionsContractRouter } from './routes/auth/reactions/entityReactionsContractRouter.js';
import { mountTemplateCommentsContractRouter } from './routes/auth/templateComments/templateCommentsContractRouter.js';
import { mountAdminVorlagenContractRouter } from './routes/auth/templates/adminVorlagenContractRouter.js';
import { mountTemplateInteractionsContractRouter } from './routes/auth/templates/templateInteractionsContractRouter.js';
import { mountUserTemplatesContractRouter } from './routes/auth/templates/userTemplatesContractRouter.js';
import { mountUserProfileContractRouter } from './routes/auth/userProfileContractRouter.js';
import { mountBoardActivityContractRouter } from './routes/boards/boardActivityContractRouter.js';
import { mountBoardAgentContractRouter } from './routes/boards/boardAgentContractRouter.js';
import { mountBoardAttachmentsContractRouter } from './routes/boards/boardAttachmentsContractRouter.js';
import { boardAttachmentUploadRouter } from './routes/boards/boardAttachmentUpload.js';
import { mountBoardCardDocumentsContractRouter } from './routes/boards/boardCardDocumentsContractRouter.js';
import { mountBoardCommentsContractRouter } from './routes/boards/boardCommentsContractRouter.js';
import { mountBoardSchedulesContractRouter } from './routes/boards/boardSchedulesContractRouter.js';
import { mountBoardsContractRouter } from './routes/boards/boardsContractRouter.js';
import { mountBoardSubscriptionsContractRouter } from './routes/boards/boardSubscriptionsContractRouter.js';
import { mountPublicBoardsContractRouter } from './routes/boards/publicBoardsContractRouter.js';
import { mountBriefingContractRouter } from './routes/briefing/briefingContractRouter.js';
import browserAgentLlmRouter from './routes/browserAgent/llmProxyRouter.js';
import { mountBundestagQaContractRouter } from './routes/bundestag/bundestagQaContractRouter.js';
import { mountCalendarContractRouter } from './routes/calendar/calendarContractRouter.js';
import { calendarFeedRouter } from './routes/calendar/calendarFeedRouter.js';
import { subscriptionAddLimiter } from './routes/calendar/subscriptionAddLimiter.js';
import { mountCanvasContractRouter } from './routes/canvas/canvasContractRouter.js';
import { mountChatGraphContractRouter } from './routes/chat/chatGraphContractRouter.js';
import { mountChatThreadSharingContractRouter } from './routes/chat/chatThreadSharingContractRouter.js';
import { mountThreadsContractRouter } from './routes/chat/threadsContractRouter.js';
import { mountToolApprovalsContractRouter } from './routes/chat/toolApprovalsContractRouter.js';
import { mountConnectionsContractRouter } from './routes/connections/connectionsContractRouter.js';
import { mountContentContractRouter } from './routes/content/contentContractRouter.js';
import { mountContentReportContractRouter } from './routes/contentReports/contentReportContractRouter.js';
import { mountDocsContractRouter } from './routes/docs/docsContractRouter.js';
import { mountDocSnapshotsContractRouter } from './routes/docs/docSnapshotsContractRouter.js';
import { mountDocumentsContractRouter } from './routes/documents/documentsContractRouter.js';
import { mountEarlyAccessContractRouter } from './routes/earlyAccess/earlyAccessContractRouter.js';
import { mountEmailContractRouter } from './routes/email/emailContractRouter.js';
import {
  explainableOwnerFilesRouter,
  explainableSharedFilesRouter,
} from './routes/explainables/explainableFilesRouter.js';
import { mountExplainablesContractRouter } from './routes/explainables/explainablesContractRouter.js';
import { mountPublicExplainablesContractRouter } from './routes/explainables/publicExplainablesContractRouter.js';
import { mountExportsContractRouter } from './routes/exports/exportsContractRouter.js';
import exportDocumentsRouter from './routes/exports/index.js';
import { mountFeedbackContractRouter } from './routes/feedback/feedbackContractRouter.js';
import imaginePureRoute from './routes/flux/imaginePure.js';
import outpaintRoute from './routes/flux/outpaint.js';
import { mountBrandFontsRouter } from './routes/fonts/brandFontsRouter.js';
import { mountFriendsContractRouter } from './routes/friends/friendsContractRouter.js';
import { mountImagePickerContractRouter } from './routes/image/imagePickerContractRouter.js';
import { pickerController as imagePickerRoute } from './routes/image/index.js';
import { mountContentSyncContractRouter } from './routes/internal/contentSyncContractRouter.js';
import {
  databaseTestRouter,
  rateLimitRouter,
  grueneApiTestRouter,
  wolkeWatchRouter,
} from './routes/internal/index.js';
import { markdownController as markdownRouter } from './routes/markdown/index.js';
import { mountMarketplaceContractRouter } from './routes/marketplace/marketplaceContractRouter.js';
import { mountMcpOAuthCallbackRouter } from './routes/mcp/mcpOAuthCallbackRouter.js';
import { mountMcpServersContractRouter } from './routes/mcp/mcpServersContractRouter.js';
import { createMcpAppsRouter } from './routes/mcp-apps/mcpAppsRouter.js';
import mcpServerRouter from './routes/mcp-server/index.js';
import { mountMediaImportContractRouter } from './routes/media/mediaImportContractRouter.js';
import meetingAudioRouter from './routes/meetings/meetingAudioController.js';
import meetingChatRouter from './routes/meetings/meetingChatController.js';
import meetingPdfRouter from './routes/meetings/meetingPdfController.js';
import { mountMeetingsContractRouter } from './routes/meetings/meetingsContractRouter.js';
import { mountMemoryContractRouter } from './routes/memory/memoryContractRouter.js';
import { mountMonitorContractRouter } from './routes/monitor/monitorContractRouter.js';
import { mountNewsletterContractRouter } from './routes/newsletter/newsletterContractRouter.js';
import { mountNotebookCollectionsContractRouter } from './routes/notebook/notebookCollectionsContractRouter.js';
import { mountNotebookContractRouter } from './routes/notebook/notebookContractRouter.js';
import { mountNotebookSharingContractRouter } from './routes/notebook/notebookSharingContractRouter.js';
import { mountNotebookWordpressContractRouter } from './routes/notebook/notebookWordpressContractRouter.js';
import { mountWolkePendingContractRouter } from './routes/notebook/wolkePendingContractRouter.js';
import notificationsRouter from './routes/notifications/index.js';
import { mountNotificationsContractRouter } from './routes/notifications/notificationsContractRouter.js';
import notificationStreamRouter from './routes/notifications/stream.js';
import {
  PARTEITAGE_IMPORT_PATH,
  parteitageImportBodyParser,
} from './routes/parteitage/importBodyParser.js';
import { mountParteitageAdminContractRouter } from './routes/parteitage/parteitageAdminContractRouter.js';
import { mountParteitageContractRouter } from './routes/parteitage/parteitageContractRouter.js';
import { parteitageMediaRouter } from './routes/parteitage/parteitageMediaRouter.js';
import { parteitageUnlockLimiter } from './routes/parteitage/unlockLimiter.js';
import { mountPdfEditorContractRouter } from './routes/pdfEditor/pdfEditorContractRouter.js';
import { pdfEditorFilesRouter } from './routes/pdfEditor/pdfEditorFiles.js';
import { pdfEditorPublicRouter } from './routes/pdfEditor/pdfEditorPublic.js';
import { mountPodcastsContractRouter } from './routes/podcasts/podcastsContractRouter.js';
import presentationExportRouter from './routes/presentations/presentationExportController.js';
import { mountPresentationsContractRouter } from './routes/presentations/presentationsContractRouter.js';
import { createPreviewPageRouter } from './routes/preview/previewPageRouter.js';
import { mountPrivacyContractRouter } from './routes/privacy/privacyContractRouter.js';
import { mountPushContractRouter } from './routes/push/pushContractRouter.js';
import { mountRecurringTasksContractRouter } from './routes/recurringTasks/recurringTasksContractRouter.js';
import { mountReisekostenContractRouter } from './routes/reisekosten/reisekostenContractRouter.js';
import { releasesRouter } from './routes/releases/index.js';
import { mountResearchContractRouter } from './routes/research/researchContractRouter.js';
import scannerRouter from './routes/scanner/index.js';
import { pollAnswerLimiter } from './routes/schedulePolls/guestAnswerLimiter.js';
import { mountPublicSchedulePollsContractRouter } from './routes/schedulePolls/publicSchedulePollsContractRouter.js';
import { mountSchedulePollsContractRouter } from './routes/schedulePolls/schedulePollsContractRouter.js';
import { mountGlobalSearchContractRouter } from './routes/search/globalSearchContractRouter.js';
import { searchImageProxyRouter } from './routes/search/index.js';
import { mountSearchGraphContractRouter } from './routes/search/searchGraphContractRouter.js';
import { mountShareContractRouter } from './routes/share/shareContractRouter.js';
import shareFileRouter from './routes/share/shareFileRouter.js';
import { mountShareReadContractRouter } from './routes/share/shareReadContractRouter.js';
import backgroundRemovalRoute from './routes/sharepic/backgroundRemoval.js';
import campaignCanvasRoute from './routes/sharepic/sharepic_canvas/campaign_canvas.js';
import { mountCampaignCanvasContractRouter } from './routes/sharepic/sharepic_canvas/campaignCanvasContractRouter.js';
import imagineLabelCanvasRoute from './routes/sharepic/sharepic_canvas/imagine_label_canvas.js';
import { mountSharepicMailContractRouter } from './routes/sharepicMail/sharepicMailContractRouter.js';
import { mountSheetsContractRouter } from './routes/sheets/sheetsContractRouter.js';
import { mountChatbotsContractRouter } from './routes/sites/chatbotsContractRouter.js';
import { molliePaymentWebhookHandler } from './routes/sites/public/molliePaymentWebhook.js';
import { mountSiteBlogContractRouter } from './routes/sites/siteBlogContractRouter.js';
import { mountSitesContractRouter } from './routes/sites/sitesContractRouter.js';
import { mountSkillPromptContractRouter } from './routes/skills/skillPromptContractRouter.js';
import { mountSkillVisibilityContractRouter } from './routes/skills/skillVisibilityContractRouter.js';
import { mountStartSuggestionsContractRouter } from './routes/startSuggestions/startSuggestionsContractRouter.js';
import { mountStudioAssetsContractRouter } from './routes/studioAssets/studioAssetsContractRouter.js';
import subtitlerRouter from './routes/subtitler/processingController.js';
import subtitlerProjectRouter from './routes/subtitler/projectController.js';
import subtitlerShareRouter from './routes/subtitler/shareController.js';
import { mountSubtitlerContractRouter } from './routes/subtitler/subtitlerContractRouter.js';
import { mountSupportContractRouter } from './routes/support/supportContractRouter.js';
import { mountTexteContractRouter } from './routes/texte/texteContractRouter.js';
import { mountTranslationContractRouter } from './routes/translation/translationContractRouter.js';
import { translationUploadRouter } from './routes/translation/translationUploadRouter.js';
import { mountTransparencyContractRouter } from './routes/transparency/transparencyContractRouter.js';
import { mountTrashContractRouter } from './routes/trash/trashContractRouter.js';
import { mountTreesContractRouter } from './routes/trees/treesContractRouter.js';
import { mountUnsplashContractRouter } from './routes/unsplash/unsplashContractRouter.js';
import { mountItemUsageContractRouter } from './routes/usage/itemUsageContractRouter.js';
import { mountUserUsageContractRouter } from './routes/usage/userUsageContractRouter.js';
import { mountAntragsgruenSitesContractRouter } from './routes/user/antragsgruenSitesContractRouter.js';
import { recentValuesRouter } from './routes/user/index.js';
import { mountLetterheadsContractRouter } from './routes/user/letterheadsContractRouter.js';
import letterheadStationeryRouter from './routes/user/letterheadStationeryRouter.js';
import { mountNuudelPollsContractRouter } from './routes/user/nuudelPollsContractRouter.js';
import { mountRecentValuesContractRouter } from './routes/user/recentValuesContractRouter.js';
import { mountUserWebsitesContractRouter } from './routes/user/userWebsitesContractRouter.js';
import { mountUserAgentsContractRouter } from './routes/userAgents/userAgentsContractRouter.js';
import { mountUserAgentsSharingContractRouter } from './routes/userAgents/userAgentsSharingContractRouter.js';
import { mountUserLibraryContractRouter } from './routes/userLibrary/userLibraryContractRouter.js';
import { mountUserTextFormsContractRouter } from './routes/userTextForms/userTextFormsContractRouter.js';
import v1ChatCompletionsRouter, {
  modelsRouter as v1ModelsRouter,
} from './routes/v1/chatCompletionsRouter.js';
import v1CollectionsRouter from './routes/v1/collectionsRouter.js';
import v1NotebooksRouter from './routes/v1/notebooksRouter.js';
import { mountVideoAiContractRouter } from './routes/videoAi/videoAiContractRouter.js';
import { mountVideoProjectsContractRouter } from './routes/videoProjects/videoProjectsContractRouter.js';
import { mountVideoRenderContractRouter } from './routes/videoRender/videoRenderContractRouter.js';
import agentSessionRouter from './routes/voice/agentSessionController.js';
import { mountSpeechContractRouter } from './routes/voice/speechContractRouter.js';
import { mountPushIngestContractRouter } from './routes/v1/pushIngestContractRouter.js';
import ttsRouter from './routes/voice/ttsController.js';
import { mountVoiceContractRouter } from './routes/voice/voiceContractRouter.js';
import voiceRouter from './routes/voice/voiceController.js';
import { mountSharedTemplateContractRouter } from './routes/vorlagen/sharedTemplateContractRouter.js';
import { mountRecentActivityContractRouter } from './routes/workplace/recentActivityContractRouter.js';
import recentActivityRouter from './routes/workplace/recentActivityController.js';
import { mountWorkplaceContractRouter } from './routes/workplace/workplaceContractRouter.js';
import { mountWrappedContractRouter } from './routes/wrapped/wrappedContractRouter.js';
import { runWithLazyModelCostPolicy } from './services/ai/modelCostPolicy.js';
import { parseAppBundle, recordAppBundleUse } from './services/appBundles/appBundleUsage.js';
import { requireEarlyAccess } from './services/earlyAccess/earlyAccess.js';
import { SCHEDULE_POLLS_ADMIN_ONLY } from './services/schedulePolls/adminOnlyGate.js';
import { MOLLIE_WEBHOOK_PATH } from './services/sites/domainOrders.js';
import * as tusServiceModule from './services/subtitler/tusService.js';
import { requireSitesAccess } from './services/user/sitesEntitlement.js';
import { WRAPPED_ADMIN_ONLY } from './services/wrapped/adminOnlyGate.js';
import { decisionLogMiddleware } from './utils/decisionLog.js';
import { toUserFacingMessage } from './utils/errors/index.js';
import { createLogger } from './utils/logger.js';
import redisClient from './utils/redis/client.js';
import { RouteStatsTracker, trackRoutes } from './utils/routeStats.js';
import { featureFromPath, runWithUsageContext } from './utils/usageContext.js';

import type { Application, Request, Response, NextFunction } from 'express';

/**
 * IP-based rate limiters for abuse prevention.
 * These are intentionally softer since most routes also have frontend-side throttling.
 * Complements the existing Redis-based per-user rate limiter (used for business quotas).
 * Disabled entirely when DISABLE_RATE_LIMITS=true (dev convenience).
 */
const isRateLimitDisabled = env.DISABLE_RATE_LIMITS;

// Bucket key: authenticated user when known, else client IP. Without this,
// users sharing an egress IP (office NAT, CGNAT, VPN) compete for one bucket.
// IPv6 addresses are normalised to their /64 prefix via ipKeyGenerator so a
// single user cannot bypass the limit by rotating low bits of their address.
const perUserOrIpKey = (req: Request): string =>
  req.user?.id ?? (req.ip ? ipKeyGenerator(req.ip) : 'anonymous');

const aiGenerationLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 200, // AI cost control lives in rateLimitMiddleware.ts; this is a safety net only
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { error: 'Too many AI generation requests, please try again later.' },
    });

const standardMutationLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 2000, // DDoS-only ceiling for writes — bulk ops can spike legitimately
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      // Skip GETs so polling endpoints (e.g. /api/subtitler/export-progress/:token,
      // fired every 2s during export) don't consume the mutation budget. The
      // limiter's purpose is abuse-prevention on writes; reads are covered by
      // authenticatedReadLimiter where it matters.
      skip: (req) => req.method === 'GET',
      message: { error: 'Too many requests, please try again later.' },
    });

// Tight limiter for the in-app feedback widget — feedback is rare, and each
// submit can carry a screenshot, so cap it well below the general write budget.
const feedbackLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { error: 'Too many requests, please try again later.' },
    });

// Support-Chat writes: a person types a few lines at a time, each send can
// carry a screenshot. Reads (the open chat polls) are not counted.
const supportWriteLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 60,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      skip: (req) => req.method === 'GET',
      message: { error: 'Too many requests, please try again later.' },
    });

// Data export builds the whole archive in memory per call — a handful per
// hour is plenty for a person and keeps a loop from tying up a worker.
const dataExportLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 60 * 60 * 1000,
      max: 5,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: {
        message: 'Du hast deine Daten gerade erst exportiert. Versuch es in einer Stunde wieder.',
      },
    });

// Each signup call triggers a Brevo mail to the person's address — cap per user.
const newsletterLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 60 * 60 * 1000,
      max: 5,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { error: 'Too many requests, please try again later.' },
    });

// Reports are rare and mail the operator — cap tightly to prevent mail flooding.
const contentReportLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 20,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { error: 'Too many requests, please try again later.' },
    });

// The memory import preview runs a model over up to 20 000 pasted characters.
// A person imports once, perhaps a few times while trying — 10 per 15 minutes.
const memoryImportPreviewLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { message: 'Zu viele Importversuche. Bitte versuche es später erneut.' },
    });

// Each import runs ffprobe and moves a file of up to 3 GB; a person finishes a
// handful of uploads at a time, so 30 per 15 minutes (tus creation has its own limit).
const mediaImportLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { error: 'Zu viele Uploads. Bitte versuche es später erneut.' },
    });

// Studio shop uploads are rare and every one may go public at once — cap
// creates and edits well below the general write budget.
const studioAssetWriteLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      skip: (req) => req.method !== 'POST' && req.method !== 'PATCH',
      message: { success: false, message: 'Zu viele Anfragen. Bitte versuche es später erneut.' },
    });

const authenticatedReadLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 10000, // DDoS-only — heavy users with many tabs + polling can hit 2–3k legitimately
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { error: 'Too many requests, please try again later.' },
    });

const publicReadLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 60 * 60 * 1000, // 1 hour
      max: 2000, // allow embeds & site visitors without tripping legitimate traffic
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserOrIpKey,
      message: { error: 'Too many requests, please try again later.' },
    });

const log = createLogger('Routes');

// Die DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md) hängt zentral an
// der echten Authentifizierung: authMiddleware löst nach erfolgreichem Login
// die ModelCostPolicy in den Lazy-ALS-Kontext auf, den das /api/*splat-
// Middleware weiter unten aufspannt — alle Auth-Pfade (auch Notebook-Stream,
// Imagine/Flux, contract router mit eigenem requireAuth) sind damit abgedeckt.
const { requireAuth, optionalAuth } = authMiddleware;
const { tusServer: _tusServer } = tusServiceModule;

// Route usage tracking
const routeTracker = new RouteStatsTracker();

export async function setupRoutes(app: Application): Promise<void> {
  // Debug: Log ALL API requests at the start
  app.use('/api/*splat', (req: Request, res: Response, next: NextFunction) => {
    if (req.originalUrl.includes('releases')) {
      console.log(`[Routes DEBUG] API request: ${req.method} ${req.originalUrl}`);
    }
    next();
  });

  // Route tracking middleware
  app.use('/api/*splat', trackRoutes(routeTracker));

  // Per-user consumption tracking context. Must run before every auth mount:
  // the store keeps a reference to `req` and reads `req.user` lazily, once
  // requireAuth has resolved it.
  // originalUrl, not req.path: inside an `app.use('/api/*splat')` mount Express
  // strips the mount prefix, so req.path would arrive without its `/api/...`.
  app.use('/api/*splat', (req: Request, _res: Response, next: NextFunction) => {
    const path = req.originalUrl.split('?')[0] ?? req.originalUrl;
    runWithUsageContext({ req, feature: featureFromPath(path) }, () =>
      runWithLazyModelCostPolicy(req, next)
    );
  });

  // Mobile bundle reach for the admin tab „App-Updates". Read on finish, when
  // requireAuth (mounted per prefix below) has resolved the account.
  app.use('/api/*splat', (req: Request, res: Response, next: NextFunction) => {
    const bundle = parseAppBundle(req.headers);
    if (bundle) {
      res.on('finish', () => {
        if (req.user?.id) recordAppBundleUse(bundle, req.user.id);
      });
    }
    next();
  });

  // Dynamic imports for ES modules
  // Auth routes - now TypeScript with subdirectory structure
  const {
    default: authRouter,
    authCoreRouter: _authCoreRouter,
    contentRouter: _userContentRouter,
    templatesRouter: _userTemplatesRouter,
    groupsRouter: _userGroupsRouter,
  } = await import('./routes/auth/index.js');
  const { default: documentsRouter } = await import('./routes/documents/index.js');
  const { internalNotebookRouter } = await import('./routes/notebook/index.js');
  const { default: nextcloudApiRouter } = await import('./routes/nextcloud/nextcloudApi.js');
  const { default: connectionsRouter } =
    await import('./routes/connections/connectionsController.js');
  const { default: vorlagenApiRouter } = await import('./routes/vorlagen/vorlagenApi.js');
  const { urlController: crawlUrlRouter } = await import('./routes/crawl/index.js');
  const { default: chatServiceRouter } = await import('./routes/chat/index.js');
  const { default: threadSharingRouter } = await import('./routes/chat/threadSharingController.js');
  const { default: gruenOMatRouter } = await import('./routes/gruenomat/gruenOMatController.js');
  const { default: mediaRouter } = await import('./routes/media/mediaController.js');
  const { default: thumbnailRouter } = await import('./routes/media/thumbnailRouter.js');
  const { default: fluxImageEditingRoute } = await import('./routes/flux/imageEditing.js');
  const { mountImageEditContractRouter } = await import('./routes/flux/imageEditContractRouter.js');
  const { mountSharepicCreatorContractRouter } =
    await import('./routes/sharepicCreator/sharepicCreatorContractRouter.js');
  const { mountSharepicVorlagenRouter } =
    await import('./routes/sharepicVorlagen/sharepicVorlagenRouter.js');
  const { default: docsRouter } = await import('./routes/docs/index.js');

  const { default: publicDocRouter } = await import('./routes/docs/publicDocController.js');
  const { default: docResolveRouter } = await import('./routes/docs/resolveController.js');
  const { default: ogDocsRouter } = await import('./routes/docs/ogController.js');
  const { default: usersRouter } = await import('./routes/users/userController.js');
  const { default: userAvatarRouter, publicAvatarRouter } =
    await import('./routes/users/userAvatar.js');
  const { default: videoRouter } = await import('./routes/video/index.js');

  // Auth routes — authLimiter applied inside authCore.ts to login/callback only
  // ts-rest contract router — sole owner of /api/auth/profile/* and
  // /api/auth/delete-account (the legacy userProfile router was removed).
  // Mounts before authRouter so its routes register first; `requireAuth` is
  // applied at the prefixes here because the contract router does not inherit
  // middleware from the later `app.use('/api/auth', ...)` mount (Express
  // middleware ordering), and every profile route requires authentication.
  app.use('/api/auth/profile', requireAuth);
  app.use('/api/auth/delete-account', requireAuth);
  app.use('/api/auth/locale', requireAuth);
  mountUserProfileContractRouter(app);
  // ts-rest contract router for admin Vorlagen — mounts BEFORE the legacy authRouter
  // so contract-modeled routes match first; unmatched paths fall through.
  // `requireAuth` is applied at the prefix here because the contract router
  // does not inherit middleware from the later `app.use('/api/auth', ...)`
  // mount (Express middleware ordering), and every admin-vorlagen route
  // requires both authentication and an is_admin check (the latter is
  // enforced per-handler via `checkIsAdmin` inside the contract).
  app.use('/api/auth/admin/vorlagen', requireAuth);
  mountAdminVorlagenContractRouter(app);
  // Admin-curated Rezepte visibility — same requireAuth-at-prefix +
  // per-handler is_admin check as admin Vorlagen above.
  app.use('/api/auth/admin/skills', requireAuth);
  // Admin-kuratierte Agenten-Sichtbarkeit — dieselbe Bauform.
  app.use('/api/auth/admin/agents', requireAuth);
  // BGST-instance admin overview (read-only) — same requireAuth-at-prefix +
  // per-handler requireInstanceAdmin check.
  app.use('/api/auth/admin/bgst', requireAuth);
  mountInstanceAdminOverviewContractRouter(app);
  // Anonymous created-content statistics — same requireAuth-at-prefix +
  // per-handler requireInstanceAdmin check.
  app.use('/api/auth/admin/statistics', requireAuth);
  mountAdminStatsContractRouter(app);
  // Store version of the mobile app — public, the answer is the same for all.
  mountAppReleaseContractRouter(app);
  // Hauptgrünerator-Super-Admin: Landesverband master data + who
  // administers which Landesverband, plus the assignment user picker.
  app.use('/api/auth/admin/landesverbaende', requireAuth);
  app.use('/api/auth/admin/users', requireAuth);
  mountLvAdminAssignmentContractRouter(app);
  // Landesverband-Admin self-service (greeting text, LV-scoped Rezepte
  // visibility, own member list) — requireAuth at the prefix, per-handler
  // requireLandesverbandAdmin re-verification for every non-`mine` route.
  app.use('/api/auth/admin/landesverband', requireAuth);
  mountLandesverbandAdminContractRouter(app);
  // ts-rest contract router for user templates (Vorlagen CRUD) — replaces the
  // legacy userTemplatesRouter. Mounts BEFORE authRouter so contract routes
  // match first. requireAuth is applied at the prefix because every route
  // requires authentication and the contract router does not inherit the
  // later `app.use('/api/auth', ...)` middleware.
  app.use('/api/auth/user-templates', requireAuth);
  app.use('/api/auth/user-templates/describe-image', requireAiConsent);
  mountUserTemplatesContractRouter(app);
  // ts-rest contract router for template likes & favorites — mounts BEFORE the
  // legacy authRouter so contract routes match first. requireAuth is applied at
  // the prefix because every route requires authentication.
  app.use('/api/auth/templates', requireAuth);
  mountTemplateInteractionsContractRouter(app);
  // Emoji reactions on group posts/comments and board comments — requireAuth
  // at the prefix; per-entity permission checks in reactionTargets.ts.
  app.use('/api/auth/reactions', requireAuth);
  mountEntityReactionsContractRouter(app);
  app.use('/api/auth/agent-comments', requireAuth);
  mountAgentCommentsContractRouter(app);
  app.use('/api/auth/template-comments', requireAuth);
  mountTemplateCommentsContractRouter(app);
  // Comments on every marketplace item; the two above are its legacy surfaces.
  app.use('/api/comments', requireAuth);
  mountEntityCommentsContractRouter(app);
  // ts-rest contract router for user prompts (custom_prompts + saved_prompts
  // CRUD) — mounts BEFORE authRouter so contract routes match first; the
  // legacy userCustomPrompts router keeps the semantic-search / discovery
  // endpoints. requireAuth at the prefixes because every route requires auth.
  app.use('/api/auth/custom_prompts', requireAuth);
  app.use('/api/auth/saved_prompts', requireAuth);
  mountPromptsContractRouter(app);
  app.use('/api/auth', authenticatedReadLimiter, authRouter);
  // ts-rest contract router for notebook collections. requireAuth is
  // applied at the prefix because all routes require authentication.
  app.use('/api/auth/notebook-collections', requireAuth);
  // WordPress-source endpoints (discover/import) — own prefix, user-scoped.
  app.use('/api/auth/notebook-wordpress', requireAuth);
  mountNotebookWordpressContractRouter(app);

  app.use('/api/auth/user-websites', requireAuth);
  mountUserWebsitesContractRouter(app);
  app.use('/api/auth/antragsgruen-sites', requireAuth);
  mountAntragsgruenSitesContractRouter(app);
  app.use('/api/auth/nuudel-polls', requireAuth);
  mountNuudelPollsContractRouter(app);
  // Letterheads (Absender for the PDF export). requireAuth at the prefix for
  // the same reason as its siblings: a contract router does not inherit the
  // later `app.use('/api/auth', ...)` middleware, and every route here reads or
  // writes user-scoped data.
  app.use('/api/auth/letterheads', requireAuth);
  mountLetterheadsContractRouter(app);
  // Eigenes Briefpapier: multipart, deshalb ein normaler Express-Router neben
  // dem Contract statt durch ihn hindurch. Pfade kollidieren nicht — der
  // Contract kennt kein /:id/stationery.
  app.use('/api/auth', letterheadStationeryRouter);
  // Neutral "my groups" endpoint used by share dialogs across features. Must
  // be `.use`'d before the contract router mounts the GET /api/auth/groups/me
  // handler so the middleware actually runs.
  app.use('/api/auth/groups', requireAuth);
  // Public-group discovery + join-request endpoints (additive to the legacy
  // group routes). Mounted under the shared `/api/auth/groups` prefix; its
  // literal paths (/discover, /:id/visibility, /:id/join-requests) don't
  // collide with any legacy group route.
  mountGroupsContractRouter(app);
  // Sharing endpoints (share mode, edit policy, group shares) — mounted BEFORE
  // the CRUD router so :id/share matches before the :id CRUD routes.
  mountNotebookSharingContractRouter(app);
  // Wolke pending-files endpoints (:id/pending-files/...) — mounted BEFORE the
  // CRUD router so they match before the :id CRUD routes.
  mountWolkePendingContractRouter(app);
  mountNotebookCollectionsContractRouter(app);
  // Daily quota of metered products: one counter for every AI entry point
  // such a product serves. Mounts nothing otherwise. Each call sits after auth
  // and consent, so a rejected request costs no slot, and before the contract.
  const meterAi = createAiMeter(app, CURRENT_PRODUCT, {
    redis: redisClient,
    limit: env.DAILY_AI_REQUESTS,
    now: () => new Date(),
  });
  // Mixed-auth contract: `optionalAuth` populates req.user without rejecting,
  // so per-handler `requireAuthUser()` gates the writes and the public/:token
  // routes still work.
  app.use('/api/auth/notebook', optionalAuth);
  // Öffentliche Notebooks fragen oft anonym — die lässt requireAiConsent
  // durch, angemeldete Aufrufe nicht.
  app.use('/api/auth/notebook/public/:token/ask', requireAiConsent);
  meterAi('/api/auth/notebook/public/:token/ask');
  mountNotebookContractRouter(app);
  // External API for partner integrations (MCP / programmatic access).
  // Auth: per-route Bearer API key middleware (requireApiKey). Rate-limited
  // per-key via apiKeyRateLimit. LV scope enforced inside each handler.
  app.use('/api/v1/notebooks', v1NotebooksRouter);
  // External push-ingest API (WordPress gruenerator-sync plugin). ts-rest contract
  // router, so the API-key + rate-limit middleware must be applied at the prefix
  // before createExpressEndpoints registers the absolute paths on `app`.
  app.use('/api/v1/push', requireApiKey, apiKeyRateLimit('push'));
  mountPushIngestContractRouter(app);
  // OpenAI-compatible model access for headless clients with their own agent
  // loop (Excel add-in). Same Bearer-API-key auth, plus a 'chat:completions'
  // scope check and a model allowlist inside the router.
  app.use('/api/v1/chat/completions', v1ChatCompletionsRouter);
  // Modell-Discovery: OpenAI-kompatible Clients fragen ${baseUrl}/models ab.
  app.use('/api/v1/models', v1ModelsRouter);
  // Modell-Endpunkt des Browser-Dienstes (browser-use, OpenAI-kompatibel).
  // Einzige Auth ist das Run-Token als Bearer, im Router geprüft — keine
  // Sitzung, deshalb nicht unter /api/internal (requireAdminToken). Der Präfix
  // steht in CUSTOM_BODY_PARSER_PATHS; der Router parst selbst (20 MB für
  // Screenshots), und zwar erst NACH der Token-Prüfung.
  app.use('/api/browser-agent/llm', browserAgentLlmRouter);
  // Public MCP collection catalog (unauthenticated, rate-limited).
  app.use('/api/v1/collections', publicReadLimiter, v1CollectionsRouter);
  // ts-rest contract router for /api/documents — mounts BEFORE the legacy documentsRouter
  // so ts-rest matches its own routes first; unmatched paths fall through.
  // requireAuth is applied at the prefix because all 3 contract routes require auth.
  app.use('/api/documents', requireAuth);
  // Nur die Datei-Uploads (OCR); reine Text-/URL-Aufnahme bettet bloß ein.
  // `upload-only` verarbeitet im Ingest-Worker, der selbst noch einmal prüft.
  app.use(
    [
      '/api/documents/upload-manual',
      '/api/documents/upload-default',
      '/api/documents/upload-only',
      '/api/documents/wolke/import',
    ],
    requireAiConsent
  );
  mountDocumentsContractRouter(app);
  // Public read endpoints — soft limiter prevents scraping
  app.use('/api/documents', publicReadLimiter, documentsRouter);
  app.use('/api/crawl-url', requireAuth, standardMutationLimiter, crawlUrlRouter);
  // ts-rest contract router for /api/recent-values (Phase 4.1 pilot)
  // Mounted BEFORE the legacy router so ts-rest matches its own routes first;
  // unmatched paths fall through to the Express fallback below. `requireAuth`
  // is applied at the prefix because all routes return user-specific data.
  app.use('/api/recent-values', requireAuth);
  mountRecentValuesContractRouter(app);
  app.use('/api/recent-values', publicReadLimiter, recentValuesRouter);
  // ts-rest contract router for /api/reisekosten (Fahrtkosten-Grünerator).
  // requireAuth at the prefix — all routes handle user-entered expense data.
  app.use('/api/reisekosten', requireAuth, standardMutationLimiter);
  app.use('/api/reisekosten/extract-beleg', requireAiConsent);
  // Uploading a Gliederung's form matches its fields with a model.
  app.use('/api/reisekosten/vorgaben/:ebene/formular', requireAiConsent);
  mountReisekostenContractRouter(app);
  // Studio shop: user Sticker and Hintergründe.
  app.use('/api/studio-assets', requireAuth, authenticatedReadLimiter, studioAssetWriteLimiter);
  mountStudioAssetsContractRouter(app);
  // Parteitage archive: media first (own Express route), then the contract routers.
  // The unlock limiter skips everything but POST .../entsperren.
  app.use('/api/parteitage', requireAuth, authenticatedReadLimiter, parteitageUnlockLimiter);
  app.use(parteitageMediaRouter);
  mountParteitageContractRouter(app);
  app.use('/api/admin/parteitage', requireAuth);
  app.post(PARTEITAGE_IMPORT_PATH, ...parteitageImportBodyParser);
  mountParteitageAdminContractRouter(app);
  // Marktplatz: Agents, Rezepte, Vorlagen, Sticker und Hintergründe in einer Liste.
  // Likes and saves are PUT/DELETE, which the studio-asset write cap skips, so
  // they take the general write ceiling.
  app.use('/api/marketplace', requireAuth, authenticatedReadLimiter, standardMutationLimiter);
  mountMarketplaceContractRouter(app);
  // Explainables. The shared routes come first and terminate before the
  // requireAuth gate on the prefix below; `/shared/:token` would otherwise be
  // read as the owner's `/:ref`.
  app.use('/api/explainables/shared', optionalAuth, explainableSharedFilesRouter);
  app.use('/api/explainables/shared', publicReadLimiter);
  mountPublicExplainablesContractRouter(app);
  app.use('/api/fonts', publicReadLimiter);
  mountBrandFontsRouter(app);
  app.use('/api/explainables', requireAuth, authenticatedReadLimiter);
  app.post('/api/explainables', aiGenerationLimiter, requireAiConsent, (_req, _res, next) =>
    next()
  );
  mountExplainablesContractRouter(app);
  app.use('/api/explainables', explainableOwnerFilesRouter);
  // PDF-Editor: JSON via ts-rest, upload/streams/export via pdfEditorFilesRouter.
  // Guests of a public link: GET-only, no auth. MUST precede the requireAuth gate below.
  app.use('/api/pdf-documents/public', publicReadLimiter, pdfEditorPublicRouter);
  app.use('/api/pdf-documents', requireAuth, authenticatedReadLimiter, standardMutationLimiter);
  mountPdfEditorContractRouter(app);
  app.use('/api/pdf-documents', pdfEditorFilesRouter);
  // Podcasts: queued here, written and voiced by services/podcasts/podcastWorker.ts.
  app.use('/api/podcasts', requireAuth, authenticatedReadLimiter);
  app.post('/api/podcasts', aiGenerationLimiter, requireAiConsent, (_req, _res, next) => next());
  // Retry can write the script anew (a podcast that failed before it had one),
  // so it needs the same consent gate as create.
  app.post('/api/podcasts/:id/retry', aiGenerationLimiter, requireAiConsent, (_req, _res, next) =>
    next()
  );
  mountPodcastsContractRouter(app);
  // Meetings: evaluated by services/meetings/meetingWorker.ts. Test phase:
  // instance admins and whoever was unlocked; the web hides it via adminToolsGate.
  app.use('/api/meetings', requireAuth, requireEarlyAccess('meetings'), authenticatedReadLimiter);
  app.post(
    [
      '/api/meetings',
      '/api/meetings/:id/retry',
      '/api/meetings/:id/protokoll',
      '/api/meetings/:id/chat/stream',
    ],
    aiGenerationLimiter,
    requireAiConsent,
    (_req, _res, next) => next()
  );
  mountMeetingsContractRouter(app);
  app.use('/api/meetings', meetingAudioRouter);
  app.use('/api/meetings', meetingChatRouter);
  app.use('/api/meetings', meetingPdfRouter);
  // The subscription link of a calendar is fetched without a login; the token in
  // it is checked, with the access behind it, on every request. Before the auth.
  app.use('/api/calendar/feed', publicReadLimiter, calendarFeedRouter);
  // Calendar of the „Termine“ area. Test phase: instance admins and whoever was unlocked.
  app.use('/api/calendar', requireAuth, requireEarlyAccess('kalender'), authenticatedReadLimiter);
  // Adding a calendar fetches an address of the person's choosing.
  app.post('/api/calendar/subscriptions', subscriptionAddLimiter);
  app.post('/api/calendar/feed', standardMutationLimiter);
  mountCalendarContractRouter(app);
  // Terminumfragen. The shared routes come first: opening and answering works for
  // everybody with the link (guests too, if the poll allows it). Managing sits
  // behind requireAuth and the feature switch.
  app.use('/api/schedule-polls/shared', optionalAuth, publicReadLimiter, pollAnswerLimiter);
  mountPublicSchedulePollsContractRouter(app);
  app.use(
    '/api/schedule-polls',
    requireAuth,
    ...(SCHEDULE_POLLS_ADMIN_ONLY ? [requireInstanceAdminMiddleware] : []),
    authenticatedReadLimiter,
    standardMutationLimiter
  );
  mountSchedulePollsContractRouter(app);
  // KI-Schnitt: queued here, analysed and cut by services/videoAi/videoAiWorker.ts.
  // Test phase: instance admins and whoever was unlocked; the web hides it via adminToolsGate.
  app.use('/api/video-ai', requireAuth, requireEarlyAccess('studio-ki-schnitt'));
  app.use('/api/video-ai', authenticatedReadLimiter);
  app.post('/api/video-ai/projects', aiGenerationLimiter, requireAiConsent, (_req, _res, next) =>
    next()
  );
  // A correction round can call Gemma (free-text request), so the same gate as create.
  app.post(
    '/api/video-ai/projects/:id/revise',
    aiGenerationLimiter,
    requireAiConsent,
    (_req, _res, next) => next()
  );
  // A render only runs ffmpeg and a few text calls, but it queues a worker job and
  // writes post texts, so it carries the same gate.
  app.post(
    '/api/video-ai/projects/:id/renders',
    aiGenerationLimiter,
    requireAiConsent,
    (_req, _res, next) => next()
  );
  mountVideoAiContractRouter(app);
  // ts-rest contract router for /api/item-usage (usage-based "favourites first"
  // ordering). requireAuth at the prefix — returns user-specific data.
  app.use('/api/item-usage', requireAuth, publicReadLimiter);
  mountItemUsageContractRouter(app);
  // ts-rest contract router for /api/user-library („Zu meinen Grüneratoren").
  // requireAuth at the prefix — strictly the caller's own list.
  app.use('/api/user-library', requireAuth, standardMutationLimiter);
  mountUserLibraryContractRouter(app);
  // ts-rest contract router for /api/usage (personal consumption statistics).
  // requireAuth at the prefix — strictly the caller's own data.
  app.use('/api/usage', requireAuth, publicReadLimiter);
  mountUserUsageContractRouter(app);
  // ts-rest contract router for /api/trees (the daily "Bäume" budget).
  // requireAuth at the prefix — strictly the caller's own allowance.
  app.use('/api/trees', requireAuth, publicReadLimiter);
  mountTreesContractRouter(app);
  // ts-rest contract router for /api/transparency (platform-wide footprint).
  // NO requireAuth, and that is the point: the response is an aggregate over
  // every user with small cells suppressed, and a transparency figure hidden
  // behind a login is not one. The limiter and the 15-minute redis cache in
  // platformUsageStats are what keep the aggregate scans from being a free
  // denial-of-service lever.
  app.use('/api/transparency', publicReadLimiter);
  mountTransparencyContractRouter(app);
  app.use('/api/scanner', publicReadLimiter, scannerRouter);

  // Alttext ist ein KI-Eingang: Anmeldung plus Art.-9-Einwilligung. Die
  // Vertragsroute braucht die Middleware auf ihrem eigenen Pfad, weil
  // createExpressEndpoints direkt auf der App registriert und die Middleware
  // eines späteren `app.use`-Mounts nie sieht.
  app.use('/api/texte/alttext', requireAuth, requireAiConsent, aiGenerationLimiter);
  mountTexteContractRouter(app);
  // DeepL-Übersetzer (Seite + Admin-Glossar). Anmeldung und Art.-9-Einwilligung
  // am Präfix, VOR dem Vertrags-Mount (createExpressEndpoints registriert auf
  // der App). Kein aiGenerationLimiter: der Dokument-Status wird alle 3 s
  // gepollt, die eigentliche Kostenbremse ist das Tagesbudget je Nutzer*in
  // (services/trees/). Der rohe Router danach trägt
  // Upload (multipart) und Download (binär), die ts-rest nicht abbildet.
  app.use('/api/translation', requireAuth, requireAiConsent, standardMutationLimiter);
  mountTranslationContractRouter(app);
  app.use('/api/translation', translationUploadRouter);
  // ts-rest contract routers — mount before legacy routers.
  // Apply requireAuth on the path prefixes BEFORE the mount calls so
  // unauthenticated requests get a 401 instead of crashing the handlers
  // with `Cannot read properties of undefined (reading 'id')`.
  app.use('/api/chat-service/threads', requireAuth);
  // compute-assets serves session-scoped files (generated PDFs, run_python
  // figures/exports) and derives the path from req.user.id — but the
  // /api/chat-service prefix below carries no auth middleware, so req.user was
  // never populated and every download 401'd. Gate the prefix like /threads.
  app.use('/api/chat-service/compute-assets', requireAuth);
  app.use('/api/chat-graph', requireAuth);
  // Resumable chat streams (reattach / cancel): auth, but no AI consent gate
  // and no generation limiter — a reconnect starts no new generation.
  app.use('/api/chat-service/streams', requireAuth, authenticatedReadLimiter);
  app.use('/api/chat-service/elicitations', requireAuth, authenticatedReadLimiter);
  // Art.-9-Einwilligung, direkt hinter requireAuth: die Middleware liest
  // req.user und lässt anonyme Aufrufe durch (die 401 gehört requireAuth).
  app.use('/api/chat-graph', requireAiConsent);
  // /api/chat-graph/stream is in CUSTOM_BODY_PARSER_PATHS (bodyParserConfig.ts)
  // so the global 10mb body parser is skipped. Install a 50mb parser scoped
  // to /api/chat-graph here so the contract router receives a parsed body
  // (large payloads: base64 image attachments).
  app.use('/api/chat-graph', jsonBody('50mb'));
  app.use('/api/chat-graph', aiGenerationLimiter);
  meterAi('/api/chat-graph/stream');
  // This prefix has no auth of its own; the router checks it, but too late.
  meterAi('/api/chat-service/notebook/stream', requireAuth, requireAiConsent);
  meterAi('/api/chat-service/summarize', requireAuth, requireAiConsent);
  meterAi('/api/chat-service/generate-system-prompt', requireAuth, requireAiConsent);
  // Dev-only: bind a decision journal per turn and dump it to CHAT_DECISION_LOG_DIR
  // so the live eval lane can render a decision map. Returns null — and mounts
  // nothing — unless NODE_ENV is development AND the directory is configured.
  const decisionLog = decisionLogMiddleware();
  if (decisionLog) app.use('/api/chat-graph', decisionLog);
  // Nur der Titel-Generator: der Verlauf muss nach einem Widerruf lesbar bleiben.
  app.use('/api/chat-service/threads/:threadId/generate-title', requireAiConsent);
  mountThreadsContractRouter(app);
  mountChatThreadSharingContractRouter(app);
  mountChatGraphContractRouter(app);
  app.use('/api/chat-service', authenticatedReadLimiter, chatServiceRouter);
  // DEPRECATED: superseded by chatThreadSharingContract (group-shares,
  // sharing/user-groups). Kept on its old paths for shipped mobile binaries
  // that still call /:id/groups and /user-groups — remove after mobile
  // adoption. The path sets are disjoint, so both can stay mounted.
  app.use('/api/chat-service/threads', authenticatedReadLimiter, threadSharingRouter);
  // optionalAuth so the gruen_o_mat limiter can bucket logged-in users as
  // 'authenticated' (50/day) instead of the 'anonymous' 20/day fallback.
  // The tool stays public — anonymous access is still allowed (anonymous = 20).
  app.use('/api/gruen-o-mat', optionalAuth, gruenOMatRouter);
  app.use(
    '/api/imagine_label_canvas',
    standardMutationLimiter,
    requireAuth,
    imagineLabelCanvasRoute
  );

  // Canvas documents (collaborative): /api/canvas CRUD via ts-rest contract.
  // requireAuth + authenticatedReadLimiter run on the /api/canvas prefix BEFORE
  // the contract endpoints (createExpressEndpoints registers handlers directly
  // on the app, bypassing later prefix middleware).
  app.use('/api/canvas', requireAuth, authenticatedReadLimiter);
  // The vision check is a model call: consent + the generation limiter, like /api/sharepic-creator.
  app.use('/api/canvas/ai-check', requireAiConsent, aiGenerationLimiter);
  mountCanvasContractRouter(app);

  // Video editor projects (collaborative documents, subtype 'video').
  app.use('/api/video-projects', requireAuth, authenticatedReadLimiter);
  mountVideoProjectsContractRouter(app);

  // Server render lane of the video editor: a render is minutes of CPU on the
  // render service, so starting one takes the mutation limiter, not the read one.
  app.use('/api/video-render', requireAuth, standardMutationLimiter);
  mountVideoRenderContractRouter(app);

  // ts-rest contract router — mount before legacy campaignCanvasRoute.
  // requireAuth läuft auf dem Prefix, weil createExpressEndpoints die Handler
  // direkt auf `app` registriert und keine spätere Prefix-Middleware erbt.
  app.use('/api/campaign_canvas', requireAuth);
  mountCampaignCanvasContractRouter(app);
  app.use('/api/campaign_canvas', standardMutationLimiter, campaignCanvasRoute);
  app.use('/api/background-removal', aiGenerationLimiter, requireAuth, backgroundRemovalRoute);

  // ts-rest contract router for user-created agents — replaces the legacy
  // userAgentsRouter. requireAuth runs before the contract mount because
  // createExpressEndpoints registers handlers directly on the app, bypassing
  // any later prefix middleware.
  app.use('/api/user-agents', requireAuth);
  // `draft` synthesizes an agent spec through Mistral. The limiter hangs on the
  // sub-path, not the prefix, so listing and reading the user's own agents do
  // not spend the AI budget.
  app.use('/api/user-agents/draft', aiGenerationLimiter, requireAiConsent);
  meterAi('/api/user-agents/draft');
  // Sharing router FIRST so the static `/api/user-agents/public` route resolves
  // before the CRUD `/api/user-agents/:identifier` param route.
  mountUserAgentsSharingContractRouter(app);
  mountUserAgentsContractRouter(app);
  // Per-user learned writing styles ("Texte anlernen"). requireAuth at the prefix.
  app.use('/api/text-forms', requireAuth);
  // `analyze` runs mistral-large over up to 140k characters and `draft`
  // synthesizes a recipe — same reasoning as /api/user-agents/draft above.
  app.use('/api/text-forms/analyze', aiGenerationLimiter, requireAiConsent);
  app.use('/api/text-forms/draft', aiGenerationLimiter, requireAiConsent);
  meterAi('/api/text-forms/analyze');
  meterAi('/api/text-forms/draft');
  meterAi('/api/text-forms/describe');
  mountUserTextFormsContractRouter(app);
  // EXPERIMENTAL: recurring agent tasks. Scheduler worker lives in server.ts.
  app.use('/api/recurring-tasks', requireAuth, authenticatedReadLimiter);
  app.use('/api/recurring-tasks/:id/run', requireAiConsent);
  mountRecurringTasksContractRouter(app);
  // Auth + rate-limiting must run before the contract mount — createExpressEndpoints
  // registers handlers directly on the app, bypassing the legacy prefix middleware.
  //   - share routes: optionalAuth populates req.user so write handlers can
  //     check it, without rejecting the public getShare/thumbnail/preview reads
  //   - everything else requires auth. The reel UI is auth-gated on every
  //     platform (only /subtitler/share/:shareToken is `public: true`), so an
  //     anonymous process-auto is a bug, not a use case — and a guaranteed
  //     req.user is what lets extractLocaleFromRequest read the profile locale
  //     (fresh from the DB via tryResolveUser's localeCache overlay) instead of
  //     falling through to the browser-derived X-User-Locale header. That
  //     fall-through is why AT users got German subtitle styles in the auto
  //     pipeline and German party names in generate-social.
  //   - standardMutationLimiter guards writes across the whole prefix (it skips
  //     GETs, so the 2s progress-polling endpoints are unaffected)
  app.use('/api/subtitler/share', optionalAuth);
  // Read limiter for the public share GETs (getShare / listMyShares) — the
  // prefix-wide standardMutationLimiter below skips GETs, so without this the
  // migrated share reads would be unthrottled. Writes get both limiters.
  app.use('/api/subtitler/share', publicReadLimiter);
  app.use('/api/subtitler', (req, res, next) => {
    // req.path is relative to the mount point here.
    if (req.path.startsWith('/share')) return next();
    void requireAuth(req, res, next);
  });
  app.use('/api/subtitler', standardMutationLimiter);
  // Art.-9-Einwilligung nur auf den KI-Eingängen des Reel-Werkzeugs:
  // /process + /process-auto starten die Transkription, /generate-social
  // textet daraus. Projektliste, Export und die Fortschritts-Polls bleiben
  // offen — sie verarbeiten nichts neu, und wer die Einwilligung widerruft,
  // muss an seine bereits erzeugten Untertitel weiter herankommen.
  app.use('/api/subtitler', (req, res, next) => {
    // req.path ist hier relativ zum Mount.
    // /process-parteitag nutzt gespeicherte Wortzeiten, kein KI-Modell: keine Einwilligung nötig.
    if (req.path.startsWith('/process-parteitag')) return next();
    if (req.path.startsWith('/process') || req.path.startsWith('/generate-social')) {
      return requireAiConsent(req, res, next);
    }
    return next();
  });
  mountSubtitlerContractRouter(app);
  // Legacy routers — binary/streaming routes only (contract handles all JSON).
  app.use('/api/subtitler', subtitlerRouter);
  app.use('/api/subtitler/projects', subtitlerProjectRouter);
  app.use('/api/subtitler/share', publicReadLimiter, subtitlerShareRouter);
  // Populate req.user for /api/share without rejecting unauthenticated reads.
  // The contract router below checks req.user.id per write handler; the legacy
  // router keeps public preview/download/thumbnail endpoints reachable.
  app.use('/api/share', optionalAuth);
  // ts-rest contract routers — mount BEFORE the legacy file router so ts-rest
  // matches the migrated routes first. Write endpoints (image/video/template/
  // push) + read/management endpoints (my/recent/templates/devices/delete/
  // publish) are contracted; only public info + file-streaming stay legacy.
  mountShareContractRouter(app);
  mountShareReadContractRouter(app);
  app.use('/api/share', publicReadLimiter, shareFileRouter);
  // Unified thumbnails. Deliberately WITHOUT requireAuth/optionalAuth: a native
  // <Image> and a plain <img> cannot send a bearer token, so the permission
  // travels in the URL as an HMAC minted by whichever list endpoint already
  // checked access. Adding auth here breaks every preview in the mobile app —
  // routes.mountGuard.vitest.ts asserts it stays open.
  app.use('/api/thumbs', publicReadLimiter, thumbnailRouter);
  // /api/transfer wurde entfernt (Wolke ist nur noch lesend); bestehende
  // Transfer-Links laufen weiter über den öffentlichen Download in /api/share.
  // ts-rest contract router for /api/email.
  app.use('/api/email', requireAuth);
  mountEmailContractRouter(app);
  // In-app feedback widget → emails the operator. requireAuth at prefix so the
  // handler can attribute feedback to the signed-in user; tight dedicated limiter.
  app.use('/api/feedback', requireAuth, feedbackLimiter);
  mountFeedbackContractRouter(app);
  // „Per Mail senden“: renders a sharepic and mails it to the person's own
  // address. Per-person limit in Redis, so it holds across cluster workers.
  const sharepicMailLimiter = rateLimitMiddleware('sharepic_mail', { autoIncrement: true });
  app.use('/api/sharepic-mail', requireAuth, sharepicMailLimiter);
  mountSharepicMailContractRouter(app);
  // Support-Chat, person side: own chat only; requireAuth at the prefix.
  app.use('/api/support', requireAuth, supportWriteLimiter);
  mountSupportContractRouter(app);
  // One-click newsletter double opt-in for the signed-in person's address.
  app.use('/api/newsletter', requireAuth, newsletterLimiter);
  mountNewsletterContractRouter(app);

  // Content reports (UGC / AI output) → emails the operator, attributed to the user.
  app.use('/api/content-reports', requireAuth, contentReportLimiter);
  mountContentReportContractRouter(app);
  app.use('/api/auth/init', publicReadLimiter, authInitRouter);
  // ts-rest contract router for /api/recent-activity — mounts BEFORE the legacy
  // router so the typed GET matches first; requireAuth at the prefix guarantees
  // req.user for both the contract handler and the legacy fall-through.
  app.use('/api/recent-activity', requireAuth);
  mountRecentActivityContractRouter(app);
  app.use('/api/recent-activity', publicReadLimiter, recentActivityRouter);

  // The Workplace's sections and format tiles (web and app read the same answer).
  app.use('/api/workplace', requireAuth, publicReadLimiter);
  mountWorkplaceContractRouter(app);

  // ts-rest contract router for /api/content — the typed read surface over the
  // user's own content, filterable by kind before the limit and paginated by
  // cursor. Additive: /api/recent-activity, /api/share/* and /api/media/* stay.
  app.use('/api/content', requireAuth, publicReadLimiter);
  mountContentContractRouter(app);
  // Papierkorb: list, restore and purge what the resources' own DELETE routes
  // moved here. requireAuth on the prefix, before the ts-rest mount.
  app.use('/api/trash', requireAuth, standardMutationLimiter);
  mountTrashContractRouter(app);
  // ts-rest contract router for notifications — mounts BEFORE the legacy router
  // so contract-modeled routes match first.
  // requireAuth applied at prefix; notification-preferences also handled here.
  // The SSE channel resolves the session itself and reports a refusal inside
  // the stream (an EventSource client cannot read status codes), so it must
  // NOT sit behind the requireAuth prefix below — see stream.ts.
  app.use('/api/notifications/stream', publicReadLimiter, notificationStreamRouter);
  app.use('/api/notifications', requireAuth);
  app.use('/api/auth/profile', requireAuth);
  mountNotificationsContractRouter(app);
  // The memory import preview calls a model: AI consent and its own limiter,
  // mounted before the prefix so both run ahead of the general one.
  app.use('/api/memory/import/preview', requireAuth, requireAiConsent, memoryImportPreviewLimiter);
  app.use(
    '/api/memory/import/from-chats',
    requireAuth,
    requireAiConsent,
    memoryImportPreviewLimiter
  );
  // Explicit user memory — auth and limiter on the prefix, because
  // createExpressEndpoints registers handlers straight on `app`.
  app.use('/api/memory', requireAuth, standardMutationLimiter);
  meterAi('/api/memory/import/preview');
  meterAi('/api/memory/import/from-chats');
  mountMemoryContractRouter(app);
  // "Deine Daten" in the Datenschutz settings. The export is a POST and gets
  // its own tight limiter on top; reads ride the authenticated read limiter.
  app.use('/api/privacy/export', requireAuth, dataExportLimiter);
  app.use('/api/privacy', requireAuth, authenticatedReadLimiter, standardMutationLimiter);
  mountPrivacyContractRouter(app);
  // Tagesbriefing (alt) — `today` zählt nur noch als Besuch bei den Friends,
  // `opened` markiert alte Briefing-Threads.
  app.use('/api/briefing', requireAuth, standardMutationLimiter);
  mountBriefingContractRouter(app);
  // App push devices — registration is rare (opt-in, token change, weekly heartbeat).
  app.use('/api/push', requireAuth, standardMutationLimiter);
  mountPushContractRouter(app);

  // Persönliche Vorschläge unter dem Start-Composer — reine Lesetür, das Modell
  // läuft im Hintergrund (services/startSuggestions/service.ts).
  app.use('/api/start-suggestions', requireAuth, authenticatedReadLimiter);
  mountStartSuggestionsContractRouter(app);
  // Grünerator Friends (experimental): access per friend is checked in the
  // router (services/friends/friendAccess.ts). `run` is one model call, the
  // mutation limiter plus the per-day ledger bound it (`force` skips the ledger,
  // admins only).
  app.use('/api/friends', requireAuth, standardMutationLimiter);
  mountFriendsContractRouter(app);
  mountModelPreferencesContractRouter(app);
  mountImageModelPreferenceContractRouter(app);
  // Skill prompt bodies. requireAuth at the prefix: the recipe catalogue is
  // public (it ships in the bundle), the prompt text behind it is not.
  app.use('/api/skills', requireAuth);
  mountSkillPromptContractRouter(app);
  // Rezepte visibility: getVisibility under /api/skills (guarded above),
  // list/setHidden under /api/auth/admin/skills (guarded near admin Vorlagen).
  // Both prefixes are set up before this single mount call.
  mountSkillVisibilityContractRouter(app);
  // Agenten-Sichtbarkeit, gleiche Bauform: `getVisibility` unter /api/agents,
  // `list`/`setHidden` unter /api/auth/admin/agents (beide Präfixe oben
  // abgesichert), ein einziger Mount-Aufruf.
  app.use('/api/agents', requireAuth);
  mountAgentVisibilityContractRouter(app);
  // Chunk-Inspektor (#3123): admin-gesicherter Blick auf das, was der Abruf zu
  // einem Dokument gespeichert hat. requireAuth am Präfix, requireInstanceAdmin
  // pro Handler — dieselbe Bauform wie die Admin-Router oben.
  app.use('/api/auth/admin/chunk-inspector', requireAuth);
  mountChunkInspectorContractRouter(app);
  // Tabellen-Reparatur: dieselbe Bauform, requireInstanceAdmin pro Handler.
  app.use('/api/auth/admin/table-repair', requireAuth);
  mountTableRepairContractRouter(app);
  // Bundestag-Q&A: Anmeldung und KI-Einwilligung am Präfix, ein Tageslimit je
  // Endpunkt (Antwort: Lesemodell; Plan: Planmodell und DIP-Fächer, eigenes,
  // höheres Limit). Vor dem Router, denn Contract-Router erben keine später
  // eingehängte Middleware.
  app.use('/api/bundestag', requireAuth, requireAiConsent);
  app.use('/api/bundestag/plan', rateLimitMiddleware('bundestag_plan', { autoIncrement: true }));
  app.use('/api/bundestag/answer', rateLimitMiddleware('bundestag_qa', { autoIncrement: true }));
  mountBundestagQaContractRouter(app);
  // Konnektor-Testseite: Google/Microsoft über Nango vor der Freigabe prüfen.
  // Gleiche Bauform: requireAuth am Präfix, requireInstanceAdmin pro Handler.
  app.use('/api/auth/admin/connector-test', requireAuth);
  mountConnectorTestContractRouter(app);
  // Meldungen (content_reports) je Ziel, gleiche Bauform: requireAuth am
  // Präfix, requireInstanceAdmin pro Handler.
  app.use('/api/auth/admin/reports', requireAuth);
  mountAdminReportsContractRouter(app);
  app.use('/api/auth/admin/render-benchmark', requireAuth);
  mountAdminRenderBenchmarkContractRouter(app);
  app.use('/api/auth/admin/server-memory', requireAuth);
  mountAdminServerMemoryContractRouter(app);
  app.use('/api/auth/admin/sharepic-quality', requireAuth);
  mountAdminSharepicQualityContractRouter(app);
  // Support-Chat, admin side: same pattern, requireInstanceAdmin per handler.
  app.use('/api/auth/admin/support', requireAuth);
  mountAdminSupportContractRouter(app);
  app.use('/api/auth/admin/content-sync', requireAuth);
  mountAdminContentSyncContractRouter(app);
  // Wrapped admin page: story status plus the dry/compute/publish run.
  app.use('/api/auth/admin/wrapped', requireAuth);
  mountAdminWrappedContractRouter(app);
  // „Next“: own early-access requests, and the admin list (requireInstanceAdmin per handler).
  app.use('/api/early-access', requireAuth, authenticatedReadLimiter);
  app.use('/api/admin/early-access', requireAuth);
  mountEarlyAccessContractRouter(app);
  app.use('/api/auth/admin/offboarding', requireAuth);
  mountAdminOffboardingContractRouter(app);
  // Per-user external MCP server registry (EXPERIMENTAL). requireAuth at the
  // prefix — every route is user-scoped and handles user-entered credentials.
  app.use('/api/mcp/servers', requireAuth);
  mountMcpServersContractRouter(app);
  // Dauerhafte Werkzeug-Freigaben im Chat („immer erlauben").
  app.use('/api/chat/tool-approvals', requireAuth);
  mountToolApprovalsContractRouter(app);
  // OAuth callback without requireAuth: it answers with a popup page, never a
  // 401. The router still resolves the session (optionalAuth) and stores tokens
  // only for the user the one-time Redis state was issued to.
  mountMcpOAuthCallbackRouter(app);
  // Inbound MCP server (mcp.gruenerator.eu/v2) — auth resolved in the router.
  if (env.MCP_SERVER_ENABLED) {
    app.use('/api/mcp-server', mcpServerRouter);
  }
  // MCP-Apps widget bridge — SYSTEM sources only (the router 403s any
  // non-system serverKey). requireAuth at the prefix; the sandboxed widget
  // iframe drives its interactive window.openai bridge through here.
  app.use('/api/mcp-apps', requireAuth, authenticatedReadLimiter, createMcpAppsRouter());
  app.use('/api/notifications', requireAuth, publicReadLimiter, notificationsRouter);
  // Finished resumable upload → Mediathek. Before mediaRouter so the prefix limiter
  // (not the generic one) applies; any logged-in person, no admin gate.
  app.use('/api/media/import-upload', requireAuth, mediaImportLimiter);
  mountMediaImportContractRouter(app);
  app.use('/api/media', requireAuth, authenticatedReadLimiter, mediaRouter);
  app.use('/api/og/docs', publicReadLimiter, ogDocsRouter);
  app.use('/api/preview/page', publicReadLimiter, createPreviewPageRouter());
  app.use('/api/docs/resolve', optionalAuth, publicReadLimiter, docResolveRouter);
  app.use('/api/docs/public', publicReadLimiter, publicDocRouter);
  // ts-rest contract router for /api/docs — mounts BEFORE the legacy docsRouter
  // so ts-rest matches its own routes first; unmatched paths fall through.
  // `requireAuth` is applied at the prefix so the contract router inherits
  // protection. The /api/og/docs, /api/docs/resolve, and /api/docs/public
  // routers above are registered first, so public docs requests match and
  // terminate before this middleware runs.
  app.use('/api/docs', requireAuth);
  app.use(
    ['/api/docs/generate', '/api/docs/ai', '/api/docs/from-import', '/api/docs/from-wolke'],
    requireAiConsent
  );
  meterAi('/api/docs/ai');
  meterAi('/api/docs/generate');
  mountDocsContractRouter(app);
  // The version history used to live in docsRouter and inherited its limiter;
  // the contract mount registers on `app`, so it gets the same limiter here.
  app.use(/^\/api\/docs\/[^/]+\/snapshots(\/|$)/, authenticatedReadLimiter);
  mountDocSnapshotsContractRouter(app);
  app.use('/api/docs', authenticatedReadLimiter, docsRouter);

  // Public board lookup (no auth). Registered first so requests terminate here
  // before the requireAuth gate below ever runs.
  app.use('/api/boards/public', publicReadLimiter);
  mountPublicBoardsContractRouter(app);
  // All authenticated board + comment endpoints are contracted via ts-rest.
  // requireAuth + the read limiter apply at the prefix; the contract routers
  // register their own routes after, so the middleware runs first.
  app.use('/api/boards', requireAuth, authenticatedReadLimiter);
  app.use('/api/board-comments', requireAuth, authenticatedReadLimiter);
  app.use('/api/board-activity', requireAuth, authenticatedReadLimiter);
  app.use('/api/board-subscriptions', requireAuth, authenticatedReadLimiter);
  app.use('/api/board-schedules', requireAuth, authenticatedReadLimiter);
  app.use('/api/board-attachments', requireAuth, authenticatedReadLimiter);
  app.use('/api/board-card-documents', requireAuth, authenticatedReadLimiter);
  app.use(
    [
      '/api/boards/generate',
      '/api/boards/:boardId/cards/:cardId/agent-run',
      '/api/board-schedules/:boardId/schedules/:scheduleId/run',
      '/api/board-schedules/:boardId/runs/:taskId/redo',
    ],
    requireAiConsent
  );
  meterAi('/api/boards/generate');
  mountBoardsContractRouter(app);
  mountBoardCommentsContractRouter(app);
  if (isAllowed(CURRENT_PRODUCT.jobs, 'boardAgent')) mountBoardAgentContractRouter(app);
  mountBoardActivityContractRouter(app);
  mountBoardSubscriptionsContractRouter(app);
  mountBoardSchedulesContractRouter(app);
  // Plain Express upload/download routes BEFORE the ts-rest contract router so the
  // multipart/binary handlers aren't shadowed by the JSON contract's validation.
  app.use('/api/board-attachments', boardAttachmentUploadRouter);
  mountBoardAttachmentsContractRouter(app);
  mountBoardCardDocumentsContractRouter(app);
  // Sheets (Univer): only the AI planning route — CRUD/share run via /api/docs/*.
  app.use('/api/sheets', requireAuth, authenticatedReadLimiter);
  app.use('/api/sheets/:id/ai', requireAiConsent);
  meterAi('/api/sheets/:id/ai');
  mountSheetsContractRouter(app);
  // Presentations (reveal.js): AI planning route + PPTX export — CRUD/share via /api/docs/*.
  app.use('/api/presentations', requireAuth, authenticatedReadLimiter);
  app.use('/api/presentations/:id/ai', requireAiConsent);
  meterAi('/api/presentations/:id/ai');
  mountPresentationsContractRouter(app);
  app.use('/api/presentations', presentationExportRouter);
  // Before the authenticated mount: the profile picture is public by profile id.
  app.use('/api/users', publicReadLimiter, publicAvatarRouter);
  app.use('/api/users', requireAuth, publicReadLimiter, userAvatarRouter, usersRouter);
  // Auth + rate-limiting run on the prefix because createExpressEndpoints
  // registers handlers directly on the app — mounting them after
  // mountVoiceContractRouter would leave the contracted routes uncovered.
  // Every voice endpoint spends AI credit or disk, so none of them are public.
  // Diese Zeile deckt /api/voice/realtime NICHT ab: der Kanal hängt am
  // `upgrade`-Handler des HTTP-Servers, den Express-Middleware nie sieht. Er
  // prüft Anmeldung und Einwilligung deshalb selbst, über `resolveUpgradeAuth`
  // in routes/voice/realtimeHandler.ts. Wer hier etwas ändert, muss dort
  // nachziehen.
  app.use('/api/voice', requireAuth, requireAiConsent, standardMutationLimiter);
  // Dictation counts in realtimeHandler.ts, for the same reason.
  meterAi('/api/voice/tts/generate');
  meterAi('/api/voice/tts/stream');
  // ts-rest contract router — mount before legacy voiceController router
  mountVoiceContractRouter(app);
  // Grünerator Voice — same prefix guard, registered before the legacy router.
  mountSpeechContractRouter(app);
  app.use('/api/voice', voiceRouter);
  app.use('/api/voice/tts', ttsRouter);
  app.use('/api/voice/agent-session', agentSessionRouter);
  // Unified "search everything" over the caller's own content. requireAuth runs
  // on the prefix because
  // createExpressEndpoints registers handlers directly on the app.
  app.use('/api/global-search', requireAuth, authenticatedReadLimiter);
  mountGlobalSearchContractRouter(app);
  // Auth + rate-limiting run on the prefix because createExpressEndpoints
  // registers the contract handlers directly on `app`, bypassing any middleware
  // passed to app.use() alongside a router.
  app.use('/api/search-graph', requireAuth, requireAiConsent);
  app.use('/api/search-graph', standardMutationLimiter);
  mountSearchGraphContractRouter(app);
  // requireAuth goes on the prefix BEFORE the contract mounts, not onto the
  // legacy `app.use` below: createExpressEndpoints registers its handlers
  // directly on `app`, so a guard added after it never runs for them (the same
  // trap that once left /api/exports open). Both surfaces are reached only from
  // the auth-gated Studio: image-picker /select and the Unsplash search burn
  // upstream quota on caller-controlled input, and /clear-cache is a mutation.
  app.use('/api/image-picker', requireAuth, publicReadLimiter);
  mountImagePickerContractRouter(app);
  app.use('/api/image-picker', imagePickerRoute);
  app.use('/api/unsplash', requireAuth, publicReadLimiter);
  mountUnsplashContractRouter(app);
  // Serves a web-search image hit through us so the reader's browser never
  // contacts the source host. requireAuth on the prefix even though every handle
  // is HMAC-signed: the signature says "we returned this URL", not "this caller
  // may spend our bandwidth", and an unauthenticated fetcher is an abuse target
  // regardless of how narrow its target set is.
  app.use('/api/search-image', requireAuth, authenticatedReadLimiter, searchImageProxyRouter);
  // Apply auth + rate limiting on the prefix BEFORE mounting the ts-rest
  // router (createExpressEndpoints registers routes directly on `app`, so the
  // prefix middleware must be in place first to gate them).
  app.use('/api/research', requireAuth, standardMutationLimiter);
  mountResearchContractRouter(app);
  app.use('/api/rate-limit', publicReadLimiter, rateLimitRouter);

  // Debug: log all requests to /api/releases/*
  app.use('/api/releases', (req, res, next) => {
    console.log(
      `[Routes] Request to /api/releases: ${req.method} ${req.path} (originalUrl: ${req.originalUrl})`
    );
    next();
  });
  app.use('/api/releases', publicReadLimiter, releasesRouter);
  // Auth + rate limiting go on the prefix BEFORE the ts-rest router, because
  // createExpressEndpoints registers directly on `app`: mounted first, it
  // matched /api/exports/pdf and /api/exports/docx before the requireAuth
  // below ever ran, leaving both generators open to unauthenticated callers.
  app.use('/api/exports', requireAuth, authenticatedReadLimiter);
  mountExportsContractRouter(app);
  app.use('/api/exports', exportDocumentsRouter);
  app.use('/api/markdown', requireAuth, publicReadLimiter, markdownRouter);
  // requireAdminToken, not requireAuth: `GET /test?create=true` and
  // `POST /sync-schema` execute schema.sql and the migration runner against the
  // live database, and the bare `GET /test` lists every table plus the pool
  // state. Both were reachable anonymously in production.
  app.use('/api/database', requireAdminToken, publicReadLimiter, databaseTestRouter);

  // ONE admin gate for the whole /api/internal prefix, mounted before any
  // internal route registers. The per-router guards below stay (they are
  // idempotent) — but the prefix is what makes "internal" a promise instead of
  // a naming convention. Without it, route-stats, gruene-api and the
  // (since removed) offboarding documentation answered anonymously while their siblings did
  // not, and every new sibling inherited the gap by default.
  app.use('/api/internal', requireAdminToken);
  app.use('/api/internal/wolke-watch', wolkeWatchRouter);
  app.use('/api/internal/gruene-api', grueneApiTestRouter);
  app.use('/api/internal/notebook', internalNotebookRouter);
  // Content-sync is a ts-rest contract router; apply the admin-token prefix
  // before the endpoints register on `app` (createExpressEndpoints uses
  // absolute paths, so prefix middleware must be mounted first).
  app.use('/api/internal/content-sync', requireAdminToken);
  mountContentSyncContractRouter(app);
  // Monitor: one contract router serves both the public /api/monitor/* routes
  // and the admin /api/internal/monitor/* refresh routes. Apply each prefix's
  // middleware before the endpoints register on `app`.
  app.use('/api/internal/monitor', requireAdminToken);
  app.use('/api/monitor', requireAuth, publicReadLimiter);
  mountMonitorContractRouter(app);
  // Grünerator Wrapped: the stories for every logged-in person (instance admins
  // only while WRAPPED_ADMIN_ONLY holds). Computing and publishing them is the
  // admin page's job (/api/auth/admin/wrapped, mounted near content-sync).
  app.use(
    '/api/wrapped',
    requireAuth,
    ...(WRAPPED_ADMIN_ONLY ? [requireInstanceAdminMiddleware] : []),
    publicReadLimiter
  );
  mountWrappedContractRouter(app);

  app.get(
    '/api/internal/route-stats',
    publicReadLimiter,
    async (req: Request, res: Response): Promise<void> => {
      try {
        const { getPostgresInstance } = await import('./database/services/PostgresService.js');
        const postgresService = getPostgresInstance();
        const limit = parseInt(req.query.limit as string) || 50;
        const stats = await postgresService.getRouteStats(limit);
        res.json({ success: true, stats, currentBuffer: routeTracker.getStatsObject() });
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        log.error(`Route stats fetch failed: ${err.message}`);
        res.status(500).json({ success: false, error: toUserFacingMessage(err) });
      }
    }
  );

  app.use('/api/video', requireAuth);
  app.use('/api/video/transcribe', requireAiConsent);
  app.use('/api/video', requireAuth, standardMutationLimiter, videoRouter);
  app.use('/api/nextcloud', requireAuth, standardMutationLimiter, nextcloudApiRouter);
  app.use('/api/connections', standardMutationLimiter, requireAuth);
  mountConnectionsContractRouter(app);
  app.use('/api/connections', connectionsRouter);
  // Link-shared Vorlagen. optionalAuth, NOT requireAuth: a Vorlage shared with
  // share_mode='public' has to open without an account, and the handler
  // answers 401 itself when the link needs one. Mounted before the legacy
  // router below (whose only route is /search, so the paths don't overlap).
  app.use('/api/vorlagen/geteilt', optionalAuth, publicReadLimiter);
  mountSharedTemplateContractRouter(app);
  // Vorlagen semantic search (chat @vorlagen picker). requireAuth is per-route.
  app.use('/api/vorlagen', authenticatedReadLimiter, vorlagenApiRouter);
  // The Sites unlock gates only what makes a new site (create and the generation that feeds
  // it); an existing site is authorized by the caller's role on it, not by their own unlock.
  app.use('/api/sites', standardMutationLimiter, requireAuth);
  app.post('/api/sites/create', requireSitesAccess);
  // A copy is a new site: the same unlock as creating one.
  app.post('/api/sites/:id/duplicate', requireSitesAccess);
  app.use('/api/sites/generate', requireSitesAccess, aiGenerationLimiter, requireAiConsent);
  mountSitesContractRouter(app);
  mountSiteBlogContractRouter(app);
  // The Chatbots of a person; each route gates itself (`mayUseChatbots`, 404 without).
  app.use('/api/chatbots', standardMutationLimiter, requireAuth);
  mountChatbotsContractRouter(app);
  // Mollie reports domain payments here; no auth, the state is read back from Mollie.
  app.post(MOLLIE_WEBHOOK_PATH, publicReadLimiter, molliePaymentWebhookHandler);
  app.use('/api/flux/green-edit', aiGenerationLimiter, fluxImageEditingRoute);
  // ts-rest contract router for image editing (multi-reference). requireAuth +
  // limiter run at the prefix because createExpressEndpoints registers
  // handlers directly on the app.
  app.use('/api/image-edit', requireAuth, requireAiConsent, aiGenerationLimiter);
  mountImageEditContractRouter(app);
  app.use('/api/sharepic-creator', requireAuth, requireAiConsent, aiGenerationLimiter);
  mountSharepicCreatorContractRouter(app);
  app.use('/api/sharepic-vorlagen', requireAuth);
  mountSharepicVorlagenRouter(app);
  app.use('/api/imagine/pure', aiGenerationLimiter, imaginePureRoute);
  app.use('/api/imagine/outpaint', aiGenerationLimiter, outpaintRoute);

  // Web redirect to frontend imagine (KI image studio)
  app.get('/web', (req: Request, res: Response) => {
    res.redirect(`${req.protocol}://${req.get('host')}/imagine`);
  });

  // Periodic flush of route stats to database
  setInterval(async () => {
    if (!routeTracker.hasStats()) return;
    const batch = routeTracker.flush();
    try {
      const { getPostgresInstance } = await import('./database/services/PostgresService.js');
      const postgresService = getPostgresInstance();
      await postgresService.batchUpdateRouteStats(batch);
    } catch {
      // Silently ignore flush errors
    }
  }, 60000);

  log.info('Routes initialized');
}

// Export the route tracker for external access if needed
export { routeTracker };

export default { setupRoutes };
