/**
 * API Routes Configuration
 * Central routing setup for all API endpoints
 */

import { isAllowed } from '@gruenerator/shared/products';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import { env } from './config/env.js';
import { CURRENT_PRODUCT } from './config/product.js';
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
import {
  mountMailInboxContractRouter,
  requireMailInboxConfigured,
} from './routes/mailInbox/mailInboxContractRouter.js';
import mailInboxFileRouter from './routes/mailInbox/mailInboxFileController.js';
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
import ttsRouter from './routes/voice/ttsController.js';
import { mountVoiceContractRouter } from './routes/voice/voiceContractRouter.js';
import voiceRouter from './routes/voice/voiceController.js';
import { mountSharedTemplateContractRouter } from './routes/vorlagen/sharedTemplateContractRouter.js';
import { mountRecentActivityContractRouter } from './routes/workplace/recentActivityContractRouter.js';
import recentActivityRouter from './routes/workplace/recentActivityController.js';
import { mountWorkplaceContractRouter } from './routes/workplace/workplaceContractRouter.js';
import { mountWrappedContractRouter } from './routes/wrapped/wrappedContractRouter.js';
import {
  adminToken,
  createMounter,
  open,
  optional,
  own,
  post,
  use,
  user,
  userBehind,
  userExcept,
  type Mounter,
  type Registrar,
} from './routes.mount.js';
import { runWithLazyModelCostPolicy } from './services/ai/modelCostPolicy.js';
import { parseAppBundle, recordAppBundleUse } from './services/appBundles/appBundleUsage.js';
import { requireEarlyAccess } from './services/earlyAccess/earlyAccess.js';
import { MAIL_INBOX_ADMIN_ONLY } from './services/mailInbox/adminOnlyGate.js';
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

import type { Application, Request, RequestHandler, Response, NextFunction } from 'express';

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
const { requireAuth } = authMiddleware;
const { tusServer: _tusServer } = tusServiceModule;

// Route usage tracking
const routeTracker = new RouteStatsTracker();

// Daily quota of metered products: one counter for every AI entry point such a
// product serves. Mounts nothing otherwise. Each one is a gate after auth and
// consent, so a rejected request costs no slot.
const meterAi =
  (path: string, ...guards: RequestHandler[]): Registrar =>
  (app) =>
    createAiMeter(app, CURRENT_PRODUCT, {
      redis: redisClient,
      limit: env.DAILY_AI_REQUESTS,
      now: () => new Date(),
    })(path, ...guards);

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

  await mountRoutes(createMounter(app));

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

/**
 * Every route of the API, in matching order. There is no `app` here on purpose:
 * a route gets in through `mount`, and `mount` asks who may use it.
 */
async function mountRoutes({ mount, gate }: Mounter): Promise<void> {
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

  // --- Auth and account ---

  // The profile routes sit before authRouter and need their own login: authRouter
  // has none on its prefix. Further mounts below add routes to the profile.
  const profile = gate(user('/api/auth/profile'));
  mount(
    [profile, user(['/api/auth/delete-account', '/api/auth/locale'])],
    mountUserProfileContractRouter
  );
  // The admin routers check the role in each handler (`checkIsAdmin`,
  // `requireInstanceAdmin`, `requireLandesverbandAdmin`).
  mount(user('/api/auth/admin/vorlagen'), mountAdminVorlagenContractRouter);
  // Rezepte and Agents visibility: the login runs ahead of authRouter's limiter,
  // the routes follow further down next to /api/skills and /api/agents.
  const adminSkills = gate(user('/api/auth/admin/skills'));
  const adminAgents = gate(user('/api/auth/admin/agents'));
  // BGST-instance admin overview (read-only).
  mount(user('/api/auth/admin/bgst'), mountInstanceAdminOverviewContractRouter);
  // Anonymous created-content statistics.
  mount(user('/api/auth/admin/statistics'), mountAdminStatsContractRouter);
  // Store version of the mobile app: the answer is the same for all.
  mount(open('/api/app/ios-store-release'), mountAppReleaseContractRouter);
  // Hauptgrünerator-Super-Admin: Landesverband master data + who
  // administers which Landesverband, plus the assignment user picker.
  mount(
    user(['/api/auth/admin/landesverbaende', '/api/auth/admin/users']),
    mountLvAdminAssignmentContractRouter
  );
  // Landesverband-Admin self-service (greeting text, LV-scoped Rezepte
  // visibility, own member list).
  mount(user('/api/auth/admin/landesverband'), mountLandesverbandAdminContractRouter);
  mount(
    [
      user('/api/auth/user-templates'),
      use('/api/auth/user-templates/describe-image', requireAiConsent),
    ],
    mountUserTemplatesContractRouter
  );
  // Template likes & favorites.
  mount(user('/api/auth/templates'), mountTemplateInteractionsContractRouter);
  // Emoji reactions on group posts/comments and board comments; per-entity
  // permission checks in reactionTargets.ts.
  mount(user('/api/auth/reactions'), mountEntityReactionsContractRouter);
  mount(user('/api/auth/agent-comments'), mountAgentCommentsContractRouter);
  mount(user('/api/auth/template-comments'), mountTemplateCommentsContractRouter);
  // Comments on every marketplace item; the two above are its legacy surfaces.
  mount(user('/api/comments'), mountEntityCommentsContractRouter);
  // custom_prompts + saved_prompts CRUD; the legacy userCustomPrompts router in
  // authRouter keeps the semantic-search / discovery endpoints.
  mount(user(['/api/auth/custom_prompts', '/api/auth/saved_prompts']), mountPromptsContractRouter);
  // authLimiter is applied inside authCore.ts to login/callback only.
  mount(
    own('/api/auth', {
      open: ['/login', '/app-callback', '/mobile/logout', '/logout', '/health', '/test', '/error'],
    }),
    use('/api/auth', authenticatedReadLimiter, authRouter)
  );
  // WordPress-source endpoints (discover/import).
  mount(user('/api/auth/notebook-wordpress'), mountNotebookWordpressContractRouter);
  mount(user('/api/auth/user-websites'), mountUserWebsitesContractRouter);
  mount(user('/api/auth/antragsgruen-sites'), mountAntragsgruenSitesContractRouter);
  mount(user('/api/auth/nuudel-polls'), mountNuudelPollsContractRouter);
  // Letterheads (Absender for the PDF export).
  mount(
    user('/api/auth/letterheads'),
    mountLetterheadsContractRouter,
    // Eigenes Briefpapier: multipart, deshalb ein normaler Express-Router neben
    // dem Contract statt durch ihn hindurch. Pfade kollidieren nicht — der
    // Contract kennt kein /:id/stationery.
    use('/api/auth', letterheadStationeryRouter)
  );
  // Groups, including the "my groups" endpoint of the share dialogs. The literal
  // paths (/discover, /:id/visibility, /:id/join-requests) don't collide with the
  // legacy group routes in authRouter.
  const groups = gate(user('/api/auth/groups'));
  mount(groups, mountGroupsContractRouter);

  // --- Notebooks ---

  // Sharing (:id/share) and the Wolke pending files (:id/pending-files/...) come
  // before the CRUD router, so they match before its :id routes. The sharing
  // contract also serves GET /api/auth/groups/me.
  mount(
    [user('/api/auth/notebook-collections'), groups],
    mountNotebookSharingContractRouter,
    mountWolkePendingContractRouter,
    mountNotebookCollectionsContractRouter
  );
  // Mixed: per-handler `requireAuthUser()` gates the writes, the public/:token
  // routes work without a login.
  mount(
    [
      optional('/api/auth/notebook'),
      // Öffentliche Notebooks fragen oft anonym — die lässt requireAiConsent
      // durch, angemeldete Aufrufe nicht.
      use('/api/auth/notebook/public/:token/ask', requireAiConsent),
      meterAi('/api/auth/notebook/public/:token/ask'),
    ],
    mountNotebookContractRouter
  );

  // --- External API ---

  // For partner integrations (MCP / programmatic access).
  // Auth: per-route Bearer API key middleware (requireApiKey). Rate-limited
  // per-key via apiKeyRateLimit. LV scope enforced inside each handler.
  mount(own('/api/v1/notebooks'), use('/api/v1/notebooks', v1NotebooksRouter));
  // OpenAI-compatible model access for headless clients with their own agent
  // loop (Excel add-in). Same Bearer-API-key auth, plus a 'chat:completions'
  // scope check and a model allowlist inside the router.
  mount(own('/api/v1/chat/completions'), use('/api/v1/chat/completions', v1ChatCompletionsRouter));
  // Modell-Discovery: OpenAI-kompatible Clients fragen ${baseUrl}/models ab.
  mount(own('/api/v1/models'), use('/api/v1/models', v1ModelsRouter));
  // Modell-Endpunkt des Browser-Dienstes (browser-use, OpenAI-kompatibel).
  // Einzige Auth ist das Run-Token als Bearer, im Router geprüft — keine
  // Sitzung, deshalb nicht unter /api/internal (requireAdminToken). Der Präfix
  // steht in CUSTOM_BODY_PARSER_PATHS; der Router parst selbst (20 MB für
  // Screenshots), und zwar erst NACH der Token-Prüfung.
  mount(own('/api/browser-agent/llm'), use('/api/browser-agent/llm', browserAgentLlmRouter));
  // MCP collection catalog.
  mount(
    open('/api/v1/collections', publicReadLimiter),
    use('/api/v1/collections', v1CollectionsRouter)
  );

  // --- Content ---

  mount(
    [
      user('/api/documents'),
      // Nur die Datei-Uploads (OCR); reine Text-/URL-Aufnahme bettet bloß ein.
      // `upload-only` verarbeitet im Ingest-Worker, der selbst noch einmal prüft.
      use(
        [
          '/api/documents/upload-manual',
          '/api/documents/upload-default',
          '/api/documents/upload-only',
          '/api/documents/wolke/import',
        ],
        requireAiConsent
      ),
    ],
    mountDocumentsContractRouter,
    // Soft limiter prevents scraping.
    use('/api/documents', publicReadLimiter, documentsRouter)
  );
  mount(user('/api/crawl-url', standardMutationLimiter), use('/api/crawl-url', crawlUrlRouter));
  mount(
    user('/api/recent-values'),
    mountRecentValuesContractRouter,
    use('/api/recent-values', publicReadLimiter, recentValuesRouter)
  );
  // Fahrtkosten-Grünerator.
  mount(
    [
      user('/api/reisekosten', standardMutationLimiter),
      use('/api/reisekosten/extract-beleg', requireAiConsent),
      // Uploading a Gliederung's form matches its fields with a model.
      use('/api/reisekosten/vorgaben/:ebene/formular', requireAiConsent),
    ],
    mountReisekostenContractRouter
  );
  // Studio shop: user Sticker and Hintergründe.
  mount(
    user('/api/studio-assets', authenticatedReadLimiter, studioAssetWriteLimiter),
    mountStudioAssetsContractRouter
  );
  // Parteitage archive: media first (own Express route), then the contract routers.
  mount(
    [
      user('/api/parteitage', authenticatedReadLimiter),
      post('/api/parteitage/:slug/entsperren', parteitageUnlockLimiter),
    ],
    use('/', parteitageMediaRouter),
    mountParteitageContractRouter
  );
  mount(
    [user('/api/admin/parteitage'), post(PARTEITAGE_IMPORT_PATH, ...parteitageImportBodyParser)],
    mountParteitageAdminContractRouter
  );
  // Marktplatz: Agents, Rezepte, Vorlagen, Sticker und Hintergründe in einer Liste.
  // Likes and saves are PUT/DELETE, which the studio-asset write cap skips, so
  // they take the general write ceiling.
  mount(
    user('/api/marketplace', authenticatedReadLimiter, standardMutationLimiter),
    mountMarketplaceContractRouter
  );
  // Explainables. The shared routes come first; `/shared/:token` would otherwise
  // be read as the owner's `/:ref`.
  mount(
    optional('/api/explainables/shared'),
    use('/api/explainables/shared', explainableSharedFilesRouter),
    use('/api/explainables/shared', publicReadLimiter),
    mountPublicExplainablesContractRouter
  );
  mount(open('/api/fonts', publicReadLimiter), mountBrandFontsRouter);
  mount(
    [
      user('/api/explainables', authenticatedReadLimiter),
      post('/api/explainables', aiGenerationLimiter, requireAiConsent),
    ],
    mountExplainablesContractRouter,
    use('/api/explainables', explainableOwnerFilesRouter)
  );
  // PDF-Editor: JSON via ts-rest, upload/streams/export via pdfEditorFilesRouter.
  // Guests of a public link (GET only) come before the login of the prefix.
  mount(
    open('/api/pdf-documents/public', publicReadLimiter),
    use('/api/pdf-documents/public', pdfEditorPublicRouter)
  );
  mount(
    user('/api/pdf-documents', authenticatedReadLimiter, standardMutationLimiter),
    mountPdfEditorContractRouter,
    use('/api/pdf-documents', pdfEditorFilesRouter)
  );
  // Podcasts: queued here, written and voiced by services/podcasts/podcastWorker.ts.
  // Retry can write the script anew (a podcast that failed before it had one),
  // so it needs the same consent gate as create.
  mount(
    [
      user('/api/podcasts', authenticatedReadLimiter),
      post('/api/podcasts', aiGenerationLimiter, requireAiConsent),
      post('/api/podcasts/:id/retry', aiGenerationLimiter, requireAiConsent),
    ],
    mountPodcastsContractRouter
  );
  // Meetings: evaluated by services/meetings/meetingWorker.ts. Test phase:
  // instance admins and whoever was unlocked; the web hides it via adminToolsGate.
  mount(
    [
      user('/api/meetings', requireEarlyAccess('meetings'), authenticatedReadLimiter),
      post(
        [
          '/api/meetings',
          '/api/meetings/:id/retry',
          '/api/meetings/:id/protokoll',
          '/api/meetings/:id/chat/stream',
        ],
        aiGenerationLimiter,
        requireAiConsent
      ),
    ],
    mountMeetingsContractRouter,
    use('/api/meetings', meetingAudioRouter, meetingChatRouter, meetingPdfRouter)
  );
  // The subscription link of a calendar is fetched without a login; the token in
  // it is checked, with the access behind it, on every request.
  mount(
    open('/api/calendar/feed', publicReadLimiter),
    use('/api/calendar/feed', calendarFeedRouter)
  );
  // Calendar of the „Termine“ area. Test phase: instance admins and whoever was unlocked.
  mount(
    [
      user('/api/calendar', requireEarlyAccess('kalender'), authenticatedReadLimiter),
      // Adding a calendar fetches an address of the person's choosing.
      post('/api/calendar/subscriptions', subscriptionAddLimiter),
      post('/api/calendar/feed', standardMutationLimiter),
    ],
    mountCalendarContractRouter
  );
  // Terminumfragen. The shared routes come first: opening and answering works for
  // everybody with the link (guests too, if the poll allows it). Managing needs a
  // login and the feature switch.
  mount(
    optional('/api/schedule-polls/shared', publicReadLimiter, pollAnswerLimiter),
    mountPublicSchedulePollsContractRouter
  );
  // Mail-Eingang: mails people forwarded to their own address. Without the mailbox
  // config it answers 404; instance admins only while MAIL_INBOX_ADMIN_ONLY holds.
  // The attachment download sits behind the same guards.
  mount(
    user(
      '/api/mail-inbox',
      requireMailInboxConfigured,
      ...(MAIL_INBOX_ADMIN_ONLY ? [requireInstanceAdminMiddleware] : []),
      requireEarlyAccess('mail-eingang'),
      authenticatedReadLimiter,
      standardMutationLimiter
    ),
    mountMailInboxContractRouter,
    use('/api/mail-inbox/attachments', mailInboxFileRouter)
  );
  mount(
    user(
      '/api/schedule-polls',
      requireEarlyAccess('terminumfragen'),
      authenticatedReadLimiter,
      standardMutationLimiter
    ),
    mountSchedulePollsContractRouter
  );
  // KI-Schnitt: queued here, analysed and cut by services/videoAi/videoAiWorker.ts.
  // Test phase: instance admins and whoever was unlocked; the web hides it via adminToolsGate.
  mount(
    [
      user('/api/video-ai', requireEarlyAccess('studio-ki-schnitt'), authenticatedReadLimiter),
      post('/api/video-ai/projects', aiGenerationLimiter, requireAiConsent),
      // A correction round can call Gemma (free-text request).
      post('/api/video-ai/projects/:id/revise', aiGenerationLimiter, requireAiConsent),
      // A render only runs ffmpeg and a few text calls, but it queues a worker
      // job and writes post texts.
      post('/api/video-ai/projects/:id/renders', aiGenerationLimiter, requireAiConsent),
    ],
    mountVideoAiContractRouter
  );
  // Usage-based "favourites first" ordering.
  mount(user('/api/item-usage', publicReadLimiter), mountItemUsageContractRouter);
  // „Zu meinen Grüneratoren“.
  mount(user('/api/user-library', standardMutationLimiter), mountUserLibraryContractRouter);
  // Personal consumption statistics.
  mount(user('/api/usage', publicReadLimiter), mountUserUsageContractRouter);
  // The daily "Bäume" budget.
  mount(user('/api/trees', publicReadLimiter), mountTreesContractRouter);
  // Platform-wide footprint. Open, and that is the point: the response is an
  // aggregate over every user with small cells suppressed, and a transparency
  // figure hidden behind a login is not one. The limiter and the 15-minute redis
  // cache in platformUsageStats are what keep the aggregate scans from being a
  // free denial-of-service lever.
  mount(open('/api/transparency', publicReadLimiter), mountTransparencyContractRouter);
  mount(own('/api/scanner'), use('/api/scanner', publicReadLimiter, scannerRouter));

  // Alttext ist ein KI-Eingang: Anmeldung plus Art.-9-Einwilligung.
  mount(
    user('/api/texte/alttext', requireAiConsent, aiGenerationLimiter),
    mountTexteContractRouter
  );
  // DeepL-Übersetzer (Seite + Admin-Glossar). Kein aiGenerationLimiter: der
  // Dokument-Status wird alle 3 s gepollt, die eigentliche Kostenbremse ist das
  // Tagesbudget je Nutzer*in (services/trees/). Der rohe Router trägt
  // Upload (multipart) und Download (binär), die ts-rest nicht abbildet.
  mount(
    user('/api/translation', requireAiConsent, authenticatedReadLimiter, standardMutationLimiter),
    mountTranslationContractRouter,
    use('/api/translation', translationUploadRouter)
  );

  // --- Chat ---

  const chatThreads = gate(user('/api/chat-service/threads'));
  mount(
    [
      chatThreads,
      // Nur der Titel-Generator: der Verlauf muss nach einem Widerruf lesbar bleiben.
      use('/api/chat-service/threads/:threadId/generate-title', requireAiConsent),
    ],
    mountThreadsContractRouter,
    mountChatThreadSharingContractRouter
  );
  // Dev-only: bind a decision journal per turn and dump it to CHAT_DECISION_LOG_DIR
  // so the live eval lane can render a decision map. Returns null — and mounts
  // nothing — unless NODE_ENV is development AND the directory is configured.
  const decisionLog = decisionLogMiddleware();
  mount(
    [
      // /api/chat-graph/stream is in CUSTOM_BODY_PARSER_PATHS (bodyParserConfig.ts)
      // so the global 10mb body parser is skipped. The 50mb parser here gives the
      // contract router a parsed body (large payloads: base64 image attachments).
      user('/api/chat-graph', requireAiConsent, jsonBody('50mb'), aiGenerationLimiter),
      meterAi('/api/chat-graph/stream'),
      ...(decisionLog ? [use('/api/chat-graph', decisionLog)] : []),
      // Resumable chat streams (reattach / cancel): auth, but no AI consent gate
      // and no generation limiter — a reconnect starts no new generation.
      user(
        ['/api/chat-service/streams', '/api/chat-service/elicitations'],
        authenticatedReadLimiter
      ),
    ],
    mountChatGraphContractRouter
  );
  mount(
    [
      // Serves session-scoped files (generated PDFs, run_python figures/exports)
      // and derives the path from req.user.id; its route has no login of its own.
      user('/api/chat-service/compute-assets'),
      own('/api/chat-service', { open: ['/agents', '/agents/:identifier', '/health'] }),
      // The router checks the login itself, but too late for the quota.
      meterAi('/api/chat-service/notebook/stream', requireAuth, requireAiConsent),
      meterAi('/api/chat-service/summarize', requireAuth, requireAiConsent),
      meterAi('/api/chat-service/generate-system-prompt', requireAuth, requireAiConsent),
    ],
    use('/api/chat-service', authenticatedReadLimiter, chatServiceRouter)
  );
  // DEPRECATED: superseded by chatThreadSharingContract (group-shares,
  // sharing/user-groups). Kept on its old paths for shipped mobile binaries
  // that still call /:id/groups and /user-groups — remove after mobile
  // adoption. The path sets are disjoint, so both can stay mounted.
  mount(
    chatThreads,
    use('/api/chat-service/threads', authenticatedReadLimiter, threadSharingRouter)
  );
  // Optional login so the gruen_o_mat limiter can bucket logged-in users as
  // 'authenticated' (50/day) instead of the 'anonymous' 20/day fallback.
  // The tool stays public — anonymous access is still allowed (anonymous = 20).
  mount(optional('/api/gruen-o-mat'), use('/api/gruen-o-mat', gruenOMatRouter));

  // --- Studio ---

  mount(
    userBehind(standardMutationLimiter, '/api/imagine_label_canvas'),
    use('/api/imagine_label_canvas', imagineLabelCanvasRoute)
  );
  // Canvas documents (collaborative).
  mount(
    [
      user('/api/canvas', authenticatedReadLimiter),
      // The vision check is a model call: consent + the generation limiter, like /api/sharepic-creator.
      use('/api/canvas/ai-check', requireAiConsent, aiGenerationLimiter),
    ],
    mountCanvasContractRouter
  );
  // Video editor projects (collaborative documents, subtype 'video').
  mount(user('/api/video-projects', authenticatedReadLimiter), mountVideoProjectsContractRouter);
  // Server render lane of the video editor: a render is minutes of CPU on the
  // render service, so starting one takes the mutation limiter, not the read one.
  mount(user('/api/video-render', standardMutationLimiter), mountVideoRenderContractRouter);
  mount(
    user('/api/campaign_canvas'),
    mountCampaignCanvasContractRouter,
    use('/api/campaign_canvas', standardMutationLimiter, campaignCanvasRoute)
  );
  mount(
    userBehind(aiGenerationLimiter, '/api/background-removal'),
    use('/api/background-removal', backgroundRemovalRoute)
  );

  // --- Agents, Rezepte, recurring tasks ---

  // Sharing router FIRST so the static `/api/user-agents/public` route resolves
  // before the CRUD `/api/user-agents/:identifier` param route.
  mount(
    [
      user('/api/user-agents'),
      // `draft` synthesizes an agent spec through Mistral. The limiter hangs on the
      // sub-path, not the prefix, so listing and reading the user's own agents do
      // not spend the AI budget.
      use('/api/user-agents/draft', aiGenerationLimiter, requireAiConsent),
      meterAi('/api/user-agents/draft'),
    ],
    mountUserAgentsSharingContractRouter,
    mountUserAgentsContractRouter
  );
  // Per-user learned writing styles ("Texte anlernen").
  mount(
    [
      user('/api/text-forms'),
      // `analyze` runs mistral-large over up to 140k characters and `draft`
      // synthesizes a recipe — same reasoning as /api/user-agents/draft above.
      use(
        ['/api/text-forms/analyze', '/api/text-forms/draft'],
        aiGenerationLimiter,
        requireAiConsent
      ),
      meterAi('/api/text-forms/analyze'),
      meterAi('/api/text-forms/draft'),
      meterAi('/api/text-forms/describe'),
    ],
    mountUserTextFormsContractRouter
  );
  // EXPERIMENTAL: recurring agent tasks. Scheduler worker lives in server.ts.
  mount(
    [
      user('/api/recurring-tasks', authenticatedReadLimiter),
      use('/api/recurring-tasks/:id/run', requireAiConsent),
    ],
    mountRecurringTasksContractRouter
  );

  // --- Reels and shares ---

  mount(
    [
      // Optional login on the share routes: the write handlers check req.user, the
      // public getShare/thumbnail/preview reads stay open. The read limiter is for
      // those and counts by hour; the limiters below apply on top.
      optional('/api/subtitler/share', publicReadLimiter),
      // Everything else needs a login. The reel UI is auth-gated on every platform
      // (only /subtitler/share/:shareToken is `public: true`), so an anonymous
      // process-auto is a bug, not a use case — and a guaranteed req.user is what
      // lets extractLocaleFromRequest read the profile locale (fresh from the DB via
      // tryResolveUser's localeCache overlay) instead of falling through to the
      // browser-derived X-User-Locale header. That fall-through is why AT users got
      // German subtitle styles in the auto pipeline and German party names in
      // generate-social. standardMutationLimiter guards writes across the whole
      // prefix. It skips GETs, so the read limiter covers the video downloads; its
      // ceiling is far above what the 2s progress polls add up to.
      userExcept('/api/subtitler', '/share', authenticatedReadLimiter, standardMutationLimiter),
      // Art.-9-Einwilligung nur auf den KI-Eingängen des Reel-Werkzeugs:
      // /process + /process-auto starten die Transkription, /generate-social
      // textet daraus. Projektliste, Export und die Fortschritts-Polls bleiben
      // offen — sie verarbeiten nichts neu, und wer die Einwilligung widerruft,
      // muss an seine bereits erzeugten Untertitel weiter herankommen.
      // /process-parteitag fehlt hier: Es nutzt gespeicherte Wortzeiten, kein KI-Modell.
      use(
        ['/api/subtitler/process', '/api/subtitler/process-auto', '/api/subtitler/generate-social'],
        requireAiConsent
      ),
    ],
    mountSubtitlerContractRouter,
    // Legacy routers — binary/streaming routes only (contract handles all JSON).
    use('/api/subtitler', subtitlerRouter),
    use('/api/subtitler/projects', subtitlerProjectRouter),
    use('/api/subtitler/share', publicReadLimiter, subtitlerShareRouter)
  );
  // The contract routers check req.user.id per write handler; the legacy router
  // keeps the public preview/download/thumbnail endpoints reachable. Write endpoints
  // (image/video/template/push) + read/management endpoints (my/recent/templates/
  // devices/delete/publish) are contracted; only public info + file-streaming stay
  // legacy.
  mount(
    optional('/api/share'),
    mountShareContractRouter,
    mountShareReadContractRouter,
    use('/api/share', publicReadLimiter, shareFileRouter)
  );
  // Unified thumbnails. Deliberately open: a native <Image> and a plain <img>
  // cannot send a bearer token, so the permission travels in the URL as an HMAC
  // minted by whichever list endpoint already checked access. A login here breaks
  // every preview in the mobile app — routes.mountGuard.vitest.ts asserts it stays open.
  mount(open('/api/thumbs', publicReadLimiter), use('/api/thumbs', thumbnailRouter));
  // /api/transfer wurde entfernt (Wolke ist nur noch lesend); bestehende
  // Transfer-Links laufen weiter über den öffentlichen Download in /api/share.

  // --- Mail, support, reports ---

  mount(user('/api/email'), mountEmailContractRouter);
  // In-app feedback widget → emails the operator, attributed to the signed-in user.
  mount(user('/api/feedback', feedbackLimiter), mountFeedbackContractRouter);
  // „Per Mail senden“: renders a sharepic and mails it to the person's own
  // address. Per-person limit in Redis, so it holds across cluster workers.
  mount(
    user('/api/sharepic-mail', rateLimitMiddleware('sharepic_mail', { autoIncrement: true })),
    mountSharepicMailContractRouter
  );
  // Support-Chat, person side: own chat only.
  mount(user('/api/support', supportWriteLimiter), mountSupportContractRouter);
  // One-click newsletter double opt-in for the signed-in person's address.
  mount(user('/api/newsletter', newsletterLimiter), mountNewsletterContractRouter);
  // Content reports (UGC / AI output) → emails the operator, attributed to the user.
  mount(user('/api/content-reports', contentReportLimiter), mountContentReportContractRouter);

  // --- Workplace and settings ---

  mount(own('/api/auth/init'), use('/api/auth/init', publicReadLimiter, authInitRouter));
  mount(
    user('/api/recent-activity'),
    mountRecentActivityContractRouter,
    use('/api/recent-activity', publicReadLimiter, recentActivityRouter)
  );
  // The Workplace's sections and format tiles (web and app read the same answer).
  mount(user('/api/workplace', publicReadLimiter), mountWorkplaceContractRouter);
  // The typed read surface over the user's own content, filterable by kind before
  // the limit and paginated by cursor. Additive: /api/recent-activity,
  // /api/share/* and /api/media/* stay.
  mount(user('/api/content', publicReadLimiter), mountContentContractRouter);
  // Papierkorb: list, restore and purge what the resources' own DELETE routes
  // moved here.
  mount(user('/api/trash', standardMutationLimiter), mountTrashContractRouter);
  // The SSE channel resolves the session itself and reports a refusal inside
  // the stream (an EventSource client cannot read status codes), so it must
  // NOT sit behind the login of /api/notifications below — see stream.ts.
  mount(
    own('/api/notifications/stream', { open: ['/'] }),
    use('/api/notifications/stream', publicReadLimiter, notificationStreamRouter)
  );
  // The notification preferences live under /api/auth/profile.
  mount(user(['/api/notifications', '/api/auth/profile']), mountNotificationsContractRouter);
  // Explicit user memory. The import previews call a model: AI consent and their
  // own limiter, ahead of the general one.
  mount(
    [
      user(
        ['/api/memory/import/preview', '/api/memory/import/from-chats'],
        requireAiConsent,
        memoryImportPreviewLimiter
      ),
      user('/api/memory', standardMutationLimiter),
      meterAi('/api/memory/import/preview'),
      meterAi('/api/memory/import/from-chats'),
    ],
    mountMemoryContractRouter
  );
  // "Deine Daten" in the Datenschutz settings. The export is a POST and gets
  // its own tight limiter on top; reads ride the authenticated read limiter.
  mount(
    [
      user('/api/privacy/export', dataExportLimiter),
      user('/api/privacy', authenticatedReadLimiter, standardMutationLimiter),
    ],
    mountPrivacyContractRouter
  );
  // Tagesbriefing (alt) — `today` zählt nur noch als Besuch bei den Friends,
  // `opened` markiert alte Briefing-Threads.
  mount(user('/api/briefing', standardMutationLimiter), mountBriefingContractRouter);
  // App push devices — registration is rare (opt-in, token change, weekly heartbeat).
  mount(user('/api/push', standardMutationLimiter), mountPushContractRouter);
  // Persönliche Vorschläge unter dem Start-Composer — reine Lesetür, das Modell
  // läuft im Hintergrund (services/startSuggestions/service.ts).
  mount(
    user('/api/start-suggestions', authenticatedReadLimiter),
    mountStartSuggestionsContractRouter
  );
  // Grünerator Friends: access per friend is checked in the
  // router (services/friends/friendAccess.ts). `run` is one model call, the
  // mutation limiter plus the per-day ledger bound it (`force` skips the ledger,
  // admins only).
  mount(user('/api/friends', standardMutationLimiter), mountFriendsContractRouter);
  mount(profile, mountModelPreferencesContractRouter, mountImageModelPreferenceContractRouter);
  // Skill prompt bodies and the Rezepte visibility. The recipe catalogue is public
  // (it ships in the bundle), the prompt text behind it is not.
  mount(
    [user('/api/skills'), adminSkills],
    mountSkillPromptContractRouter,
    mountSkillVisibilityContractRouter
  );
  // Agenten-Sichtbarkeit, gleiche Bauform.
  mount([user('/api/agents'), adminAgents], mountAgentVisibilityContractRouter);

  // --- Admin pages (requireInstanceAdmin per handler) ---

  // Chunk-Inspektor (#3123): was der Abruf zu einem Dokument gespeichert hat.
  mount(user('/api/auth/admin/chunk-inspector'), mountChunkInspectorContractRouter);
  mount(user('/api/auth/admin/table-repair'), mountTableRepairContractRouter);
  // Konnektor-Testseite: Google/Microsoft über Nango vor der Freigabe prüfen.
  mount(user('/api/auth/admin/connector-test'), mountConnectorTestContractRouter);
  // Meldungen (content_reports) je Ziel.
  mount(user('/api/auth/admin/reports'), mountAdminReportsContractRouter);
  mount(user('/api/auth/admin/render-benchmark'), mountAdminRenderBenchmarkContractRouter);
  mount(user('/api/auth/admin/server-memory'), mountAdminServerMemoryContractRouter);
  mount(user('/api/auth/admin/sharepic-quality'), mountAdminSharepicQualityContractRouter);
  // Support-Chat, admin side.
  mount(user('/api/auth/admin/support'), mountAdminSupportContractRouter);
  mount(user('/api/auth/admin/content-sync'), mountAdminContentSyncContractRouter);
  // Wrapped admin page: story status plus the dry/compute/publish run.
  mount(user('/api/auth/admin/wrapped'), mountAdminWrappedContractRouter);
  // „Next“: own early-access requests, and the admin list.
  mount(
    [user('/api/early-access', authenticatedReadLimiter), user('/api/admin/early-access')],
    mountEarlyAccessContractRouter
  );
  mount(user('/api/auth/admin/offboarding'), mountAdminOffboardingContractRouter);

  // --- Bundestag, MCP ---

  // Bundestag-Q&A: ein Tageslimit je Endpunkt (Antwort: Lesemodell; Plan:
  // Planmodell und DIP-Fächer, eigenes, höheres Limit).
  mount(
    [
      user('/api/bundestag', requireAiConsent),
      use('/api/bundestag/plan', rateLimitMiddleware('bundestag_plan', { autoIncrement: true })),
      use('/api/bundestag/answer', rateLimitMiddleware('bundestag_qa', { autoIncrement: true })),
    ],
    mountBundestagQaContractRouter
  );
  // Per-user external MCP server registry (EXPERIMENTAL): every route is
  // user-scoped and handles user-entered credentials.
  mount(user('/api/mcp/servers'), mountMcpServersContractRouter);
  // Dauerhafte Werkzeug-Freigaben im Chat („immer erlauben“).
  mount(user('/api/chat/tool-approvals'), mountToolApprovalsContractRouter);
  // The OAuth callback answers with a popup page, never a 401. Its route still
  // resolves the session (optionalAuth) and stores tokens only for the user the
  // one-time Redis state was issued to.
  mount(own('/api/mcp/auth', { open: ['/client-metadata.json'] }), mountMcpOAuthCallbackRouter);
  // Inbound MCP server (mcp.gruenerator.eu/v2) — auth resolved in the handler.
  if (env.MCP_SERVER_ENABLED) {
    mount(own('/api/mcp-server', { open: ['/'] }), use('/api/mcp-server', mcpServerRouter));
  }
  // MCP-Apps widget bridge — SYSTEM sources only (the router 403s any
  // non-system serverKey). The sandboxed widget iframe drives its interactive
  // window.openai bridge through here.
  mount(
    user('/api/mcp-apps', authenticatedReadLimiter),
    use('/api/mcp-apps', createMcpAppsRouter())
  );
  mount(
    user('/api/notifications', publicReadLimiter),
    use('/api/notifications', notificationsRouter)
  );

  // --- Media, docs, boards ---

  // Finished resumable upload → Mediathek. Before mediaRouter so this limiter
  // (not the generic one) applies; any logged-in person, no admin gate.
  mount(user('/api/media/import-upload', mediaImportLimiter), mountMediaImportContractRouter);
  mount(user('/api/media', authenticatedReadLimiter), use('/api/media', mediaRouter));
  mount(open('/api/og/docs', publicReadLimiter), use('/api/og/docs', ogDocsRouter));
  mount(
    open('/api/preview/page', publicReadLimiter),
    use('/api/preview/page', createPreviewPageRouter())
  );
  // These two come before the login of /api/docs.
  mount(
    optional('/api/docs/resolve', publicReadLimiter),
    use('/api/docs/resolve', docResolveRouter)
  );
  mount(open('/api/docs/public', publicReadLimiter), use('/api/docs/public', publicDocRouter));
  mount(
    [
      user('/api/docs'),
      use(
        ['/api/docs/generate', '/api/docs/ai', '/api/docs/from-import', '/api/docs/from-wolke'],
        requireAiConsent
      ),
      meterAi('/api/docs/ai'),
      meterAi('/api/docs/generate'),
    ],
    mountDocsContractRouter,
    // The version history used to live in docsRouter and inherited its limiter.
    use(/^\/api\/docs\/[^/]+\/snapshots(\/|$)/, authenticatedReadLimiter),
    mountDocSnapshotsContractRouter,
    use('/api/docs', authenticatedReadLimiter, docsRouter)
  );
  // Public board lookup, before the login of /api/boards.
  mount(open('/api/boards/public', publicReadLimiter), mountPublicBoardsContractRouter);
  mount(
    [
      user(
        [
          '/api/boards',
          '/api/board-comments',
          '/api/board-activity',
          '/api/board-subscriptions',
          '/api/board-schedules',
          '/api/board-attachments',
          '/api/board-card-documents',
        ],
        authenticatedReadLimiter
      ),
      use(
        [
          '/api/boards/generate',
          '/api/boards/:boardId/cards/:cardId/agent-run',
          '/api/board-schedules/:boardId/schedules/:scheduleId/run',
          '/api/board-schedules/:boardId/runs/:taskId/redo',
        ],
        requireAiConsent
      ),
      meterAi('/api/boards/generate'),
    ],
    mountBoardsContractRouter,
    mountBoardCommentsContractRouter,
    ...(isAllowed(CURRENT_PRODUCT.jobs, 'boardAgent') ? [mountBoardAgentContractRouter] : []),
    mountBoardActivityContractRouter,
    mountBoardSubscriptionsContractRouter,
    mountBoardSchedulesContractRouter,
    // Plain Express upload/download routes BEFORE the ts-rest contract router so the
    // multipart/binary handlers aren't shadowed by the JSON contract's validation.
    use('/api/board-attachments', boardAttachmentUploadRouter),
    mountBoardAttachmentsContractRouter,
    mountBoardCardDocumentsContractRouter
  );
  // Sheets (Univer): only the AI planning route — CRUD/share run via /api/docs/*.
  mount(
    [
      user('/api/sheets', authenticatedReadLimiter),
      use('/api/sheets/:id/ai', requireAiConsent),
      meterAi('/api/sheets/:id/ai'),
    ],
    mountSheetsContractRouter
  );
  // Presentations (reveal.js): AI planning route + PPTX export — CRUD/share via /api/docs/*.
  mount(
    [
      user('/api/presentations', authenticatedReadLimiter),
      use('/api/presentations/:id/ai', requireAiConsent),
      meterAi('/api/presentations/:id/ai'),
    ],
    mountPresentationsContractRouter,
    use('/api/presentations', presentationExportRouter)
  );
  // The profile picture is public by profile id, the rest of /api/users is not.
  mount(open('/api/users', publicReadLimiter), use('/api/users', publicAvatarRouter));
  mount(user('/api/users', publicReadLimiter), use('/api/users', userAvatarRouter, usersRouter));
  // Every voice endpoint spends AI credit or disk, so none of them are public.
  // Diese Zeile deckt /api/voice/realtime NICHT ab: der Kanal hängt am
  // `upgrade`-Handler des HTTP-Servers, den Express-Middleware nie sieht. Er
  // prüft Anmeldung und Einwilligung deshalb selbst, über `resolveUpgradeAuth`
  // in routes/voice/realtimeHandler.ts. Wer hier etwas ändert, muss dort
  // nachziehen.
  mount(
    [
      user('/api/voice', requireAiConsent, standardMutationLimiter),
      // Dictation counts in realtimeHandler.ts, for the same reason.
      meterAi('/api/voice/tts/generate'),
      meterAi('/api/voice/tts/stream'),
    ],
    mountVoiceContractRouter,
    mountSpeechContractRouter,
    use('/api/voice', voiceRouter),
    use('/api/voice/tts', ttsRouter),
    use('/api/voice/agent-session', agentSessionRouter)
  );

  // --- Search ---

  // Unified "search everything" over the caller's own content.
  mount(user('/api/global-search', authenticatedReadLimiter), mountGlobalSearchContractRouter);
  mount(
    user('/api/search-graph', requireAiConsent, standardMutationLimiter),
    mountSearchGraphContractRouter
  );
  // Both are reached only from the auth-gated Studio: image-picker /select and the
  // Unsplash search burn upstream quota on caller-controlled input, and
  // /clear-cache is a mutation.
  mount(
    user('/api/image-picker', publicReadLimiter),
    mountImagePickerContractRouter,
    use('/api/image-picker', imagePickerRoute)
  );
  mount(user('/api/unsplash', publicReadLimiter), mountUnsplashContractRouter);
  // Serves a web-search image hit through us so the reader's browser never
  // contacts the source host. A login even though every handle is HMAC-signed:
  // the signature says "we returned this URL", not "this caller may spend our
  // bandwidth", and an unauthenticated fetcher is an abuse target regardless of
  // how narrow its target set is.
  mount(
    user('/api/search-image', authenticatedReadLimiter),
    use('/api/search-image', searchImageProxyRouter)
  );
  mount(user('/api/research', standardMutationLimiter), mountResearchContractRouter);

  // --- Releases, exports ---

  mount(open('/api/rate-limit', publicReadLimiter), use('/api/rate-limit', rateLimitRouter));
  mount(
    open(
      '/api/releases',
      // Debug: log all requests to /api/releases/*
      (req, _res, next) => {
        console.log(
          `[Routes] Request to /api/releases: ${req.method} ${req.path} (originalUrl: ${req.originalUrl})`
        );
        next();
      },
      publicReadLimiter
    ),
    use('/api/releases', releasesRouter)
  );
  mount(
    user('/api/exports', authenticatedReadLimiter),
    mountExportsContractRouter,
    use('/api/exports', exportDocumentsRouter)
  );
  mount(user('/api/markdown', publicReadLimiter), use('/api/markdown', markdownRouter));

  // --- Internal ---

  // The admin token, not a login: `GET /test?create=true` and
  // `POST /sync-schema` execute schema.sql and the migration runner against the
  // live database, and the bare `GET /test` lists every table plus the pool
  // state. Both were reachable anonymously in production.
  mount(adminToken('/api/database', publicReadLimiter), use('/api/database', databaseTestRouter));
  // ONE admin gate for the whole /api/internal prefix, before any internal route.
  // The per-router guards below stay (they are idempotent) — but the prefix is
  // what makes "internal" a promise instead of a naming convention. Without it,
  // route-stats, gruene-api and the (since removed) offboarding documentation
  // answered anonymously while their siblings did not.
  const internal = gate(adminToken('/api/internal'));
  mount(
    internal,
    use('/api/internal/wolke-watch', wolkeWatchRouter),
    use('/api/internal/gruene-api', grueneApiTestRouter),
    use('/api/internal/notebook', internalNotebookRouter)
  );
  mount(adminToken('/api/internal/content-sync'), mountContentSyncContractRouter);
  // Monitor: one contract router serves both the /api/monitor/* routes of every
  // logged-in person and the /api/internal/monitor/* refresh routes.
  mount(
    [adminToken('/api/internal/monitor'), user('/api/monitor', publicReadLimiter)],
    mountMonitorContractRouter
  );
  // Grünerator Wrapped: the stories for every logged-in person (instance admins
  // only while WRAPPED_ADMIN_ONLY holds). Computing and publishing them is the
  // admin page's job (/api/auth/admin/wrapped, mounted near content-sync).
  mount(
    user(
      '/api/wrapped',
      ...(WRAPPED_ADMIN_ONLY ? [requireInstanceAdminMiddleware] : []),
      publicReadLimiter
    ),
    mountWrappedContractRouter
  );
  mount(internal, (app) => {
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
  });

  // --- Video, connections, Vorlagen ---

  mount(
    [
      user('/api/video'),
      use('/api/video/transcribe', requireAiConsent),
      user('/api/video', standardMutationLimiter),
    ],
    use('/api/video', videoRouter)
  );
  mount(user('/api/nextcloud', standardMutationLimiter), use('/api/nextcloud', nextcloudApiRouter));
  mount(
    userBehind(standardMutationLimiter, '/api/connections'),
    mountConnectionsContractRouter,
    use('/api/connections', connectionsRouter)
  );
  // Link-shared Vorlagen. Optional login: a Vorlage shared with
  // share_mode='public' has to open without an account, and the handler
  // answers 401 itself when the link needs one.
  mount(optional('/api/vorlagen/geteilt', publicReadLimiter), mountSharedTemplateContractRouter);
  // Vorlagen semantic search (chat @vorlagen picker).
  mount(own('/api/vorlagen'), use('/api/vorlagen', authenticatedReadLimiter, vorlagenApiRouter));

  // --- Sites ---

  // The Sites unlock gates only what makes a new site (create, a copy, and the generation
  // that feeds it); an existing site is authorized by the caller's role on it, not by their
  // own unlock.
  mount(
    [
      userBehind(standardMutationLimiter, '/api/sites'),
      post('/api/sites/create', requireSitesAccess),
      post('/api/sites/:id/duplicate', requireSitesAccess),
      use('/api/sites/generate', requireSitesAccess, aiGenerationLimiter, requireAiConsent),
    ],
    mountSitesContractRouter,
    mountSiteBlogContractRouter
  );
  // The Chatbots of a person; each route gates itself (`mayUseChatbots`, 404 without).
  mount(userBehind(standardMutationLimiter, '/api/chatbots'), mountChatbotsContractRouter);
  // Mollie reports domain payments here; the state is read back from Mollie.
  mount(
    open(MOLLIE_WEBHOOK_PATH),
    post(MOLLIE_WEBHOOK_PATH, publicReadLimiter, molliePaymentWebhookHandler)
  );

  // --- Image generation ---

  mount(
    own('/api/flux/green-edit'),
    use('/api/flux/green-edit', aiGenerationLimiter, fluxImageEditingRoute)
  );
  // Image editing (multi-reference).
  mount(
    user('/api/image-edit', requireAiConsent, aiGenerationLimiter),
    mountImageEditContractRouter
  );
  mount(
    user('/api/sharepic-creator', requireAiConsent, aiGenerationLimiter),
    mountSharepicCreatorContractRouter
  );
  mount(user('/api/sharepic-vorlagen'), mountSharepicVorlagenRouter);
  mount(own('/api/imagine/pure'), use('/api/imagine/pure', aiGenerationLimiter, imaginePureRoute));
  mount(
    own('/api/imagine/outpaint'),
    use('/api/imagine/outpaint', aiGenerationLimiter, outpaintRoute)
  );

  // Web redirect to frontend imagine (KI image studio)
  mount(open('/web'), (app) => {
    app.get('/web', (req: Request, res: Response) => {
      res.redirect(`${req.protocol}://${req.get('host')}/imagine`);
    });
  });
}

// Export the route tracker for external access if needed
export { routeTracker };

export default { setupRoutes };
