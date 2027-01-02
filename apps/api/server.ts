/**
 * Server Entry Point
 * Main Express server with cluster support and graceful shutdown
 */

// Load environment variables FIRST before any other imports
import 'dotenv/config';
import { spawn } from 'child_process';
import cluster from 'cluster';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

import { CANVAS_RENDER_SERVICE_HEADER } from '@gruenerator/contracts';
import { isAllowed } from '@gruenerator/shared/products';
import compression from 'compression';
import cors from 'cors';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { isHttpError } from 'http-errors';
import morgan from 'morgan';
import multer from 'multer';

import { runsJob, type JobName } from './config/backgroundJobs.js';
import { createCorsOptions } from './config/cors.js';
import { env } from './config/env.js';
import { CURRENT_INSTANCE } from './config/instance.js';
import { isMcpAppCorsPath, isMcpAppSandboxOrigin, mcpAppCors } from './config/mcpAppCors.js';
import { assertProductConfig, CURRENT_PRODUCT } from './config/product.js';
import { getServerConfig } from './config/serverConfig.js';
import { siteOrigin } from './config/sitesOrigin.js';
import { uploadsPath } from './config/uploadsRoot.js';
import { holdMasterJobLock } from './database/services/PostgresService/masterJobLock.js';
import { Sentry } from './lib/sentry.js';
import { requireAuth } from './middleware/authMiddleware.js';
import { shouldSkipBodyParser } from './middleware/bodyParserConfig.js';
import { createCacheMiddleware } from './middleware/cacheMiddleware.js';
import { shouldCompress } from './middleware/compressionFilter.js';
import { jsonBody } from './middleware/jsonBody.js';
import { createProductGate } from './middleware/productGate.js';
import { requireInstanceAdminMiddleware } from './middleware/requireInstanceAdminMiddleware.js';
import { createPublicHealthHandler } from './routes/publicHealth.js';
import {
  CUSTOM_DOMAIN_LIST_PATH,
  customDomainListHandler,
} from './routes/sites/public/customDomainList.js';
import {
  createSiteAssets,
  defaultSiteAssetPaths,
  type SiteAssets,
} from './routes/sites/public/siteAssets.js';
import { createSitePagesRouter } from './routes/sites/public/sitePages.js';
import { SITE_ROBOTS } from './routes/sites/public/siteSecurity.js';
import {
  createSitesHostGate,
  createSitesUnavailableGate,
  sitesReadLimiter,
} from './routes/sites/public/sitesHostGate.js';
import { setupRoutes } from './routes.js';
import {
  startModelLatencyCleanup,
  startModelLatencyRollup,
  stopModelLatencyRollup,
} from './services/ai/modelLatencyStore.js';
import { startBoardAgentWorker } from './services/boards/boardAgentWorker.js';
import { startBoardScheduleWorker } from './services/boards/boardScheduleWorker.js';
import { startCardDueReminderWorker } from './services/boards/cardDueReminderWorker.js';
import { startCalendarNoticeWorker } from './services/calendar/events/eventNoticeWorker.js';
import { isRenderServiceAssetRequest } from './services/canvasRender/assetToken.js';
import { startNotebookLinkCleanup } from './services/cleanup/notebookLinkCleanupService.js';
import { startSchedulePollSweeper } from './services/cleanup/schedulePollSweeper.js';
import { startSupportThreadSweeper } from './services/cleanup/supportThreadSweeper.js';
import { startTemporaryThreadSweeper } from './services/cleanup/temporaryThreadSweeper.js';
import { startUploadsCleanup } from './services/cleanup/uploadsCleanupService.js';
import { startCollabSearchIndexWorker } from './services/docs/collabSearchIndex.js';
import { startDocsIndexRefresh } from './services/docs/docsIndexRefresh.js';
import { startDocumentIngestWorker } from './services/document-services/DocumentProcessingService/documentIngestWorker.js';
import { startDocumentMetaWorker } from './services/documentMeta/documentMetaWorker.js';
import { startExplainableImageWorker } from './services/explainables/explainableImageWorker.js';
import { startFriendWorker } from './services/friends/friendWorker.js';
import { startMailInboxFetch } from './services/mailInbox/fetcher.js';
import { startMeetingWorker } from './services/meetings/meetingWorker.js';
import { startNotificationCleanup } from './services/notifications/notificationCleanupService.js';
import { startPodcastWorker } from './services/podcasts/podcastWorker.js';
import { startPushDeviceSweeper } from './services/push/pushDeviceSweeper.js';
import { startRecurringTaskWorker } from './services/recurringTasks/recurringTaskWorker.js';
import { startDeepResearchCleanup } from './services/research/deepAgent/resumableRuns.js';
import { startContentSyncDispatcher } from './services/scrapers/contentSyncDispatcher.js';
import {
  LV_SOCIAL_IMAGE_DIR,
  LV_SOCIAL_IMAGE_PATH,
} from './services/scrapers/utils/lvSocialImages.js';
import { startMemoryRecorder } from './services/serverMemory/memoryRecorder.js';
import { startSharepicQualitySweeper } from './services/sharepicQuality/sharepicQuality.js';
import { publicBlog } from './services/sites/blog/publicBlog.js';
import {
  answerForBot,
  answerForHandle,
  botPageBySlug,
  chatbotViewForHandle,
  voteForBot,
  voteForHandle,
} from './services/sites/chatbot/publicChatbot.js';
import {
  customHostnameForHandle,
  lookupCustomHost,
  startCustomHostRefresh,
} from './services/sites/customDomainHosts.js';
import { customDomainTarget, startCustomDomainCheck } from './services/sites/customDomains.js';
import { startDomainOrderSync } from './services/sites/domainOrders.js';
import { loadFormatArticles } from './services/sites/formatArticles.js';
import { publicSiteLanguages } from './services/sites/languages/languageVersions.js';
import { loadPublishedSite } from './services/sites/publishedSite.js';
import { loadSitePreview } from './services/sites/sitePreview.js';
import { startCleanupScheduler as startExportCleanup } from './services/subtitler/exportCleanupService.js';
import { tusServer, handleBinaryUpload } from './services/subtitler/tusService.js';
import { shutdownLangfuseTelemetry } from './services/telemetry/langfuseTelemetry.js';
import { startTrashPurge } from './services/trash/trashPurgeService.js';
import { unsplashCredits } from './services/unsplash/unsplashPhotos.js';
import { stopUsageTracking } from './services/usage/UsageTrackingService.js';
import { startVideoAiRenderWorker } from './services/videoAi/render/renderWorker.js';
import { startVideoAiWorker } from './services/videoAi/videoAiWorker.js';
import { getCorsOrigins, PRIMARY_DOMAIN } from './utils/domainUtils.js';
import { createLogger } from './utils/logger.js';
import { createHealthServer, readProcessHealth } from './utils/processHealth.js';
import { redactLinkTokens } from './utils/redactLinkTokens.js';
import redisClient, { ensureConnected, checkRedisHealth } from './utils/redis/client.js';
import {
  createMasterShutdownHandler,
  createWorkerShutdownHandler,
} from './utils/shutdown/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const log = createLogger('Server');
const _numCPUs = os.cpus().length;

const isDev = env.NODE_ENV !== 'production';
const workerCount = env.WORKER_COUNT;
const skipCluster = isDev || workerCount <= 0;

// Before forking or connecting to anything.
assertProductConfig({
  product: env.PRODUCT,
  instanceId: env.INSTANCE_ID,
  primaryDomain: process.env.PRIMARY_DOMAIN,
});

/** Runs a background job only where the product lists it and this role is its place. */
function startJob(name: JobName, start: () => void): void {
  if (runsJob(env.PROCESS_ROLE, CURRENT_PRODUCT, name)) start();
}

/** Once per deployment: the cluster master runs them, or the single process. */
const MASTER_JOBS: ReadonlyArray<[JobName, () => void]> = [
  ['exportCleanup', startExportCleanup],
  ['uploadsCleanup', startUploadsCleanup],
  ['notebookLinkCleanup', startNotebookLinkCleanup],
  ['trashPurge', startTrashPurge],
  ['temporaryThreadSweeper', startTemporaryThreadSweeper],
  ['schedulePollSweeper', startSchedulePollSweeper],
  ['supportThreadSweeper', startSupportThreadSweeper],
  ['sharepicQualitySweeper', startSharepicQualitySweeper],
  ['pushDeviceSweeper', startPushDeviceSweeper],
  ['customDomainCheck', startCustomDomainCheck],
  ['domainOrderSync', startDomainOrderSync],
  ['notificationCleanup', startNotificationCleanup],
  ['deepResearchCleanup', startDeepResearchCleanup],
  ['modelLatencyCleanup', startModelLatencyCleanup],
  ['mailInboxFetch', startMailInboxFetch],
];

function launchMasterJobs(): void {
  const launch = () => MASTER_JOBS.forEach(([name, start]) => startJob(name, start));
  if (env.PROCESS_ROLE !== 'jobs') {
    launch();
    return;
  }
  // A second `jobs` process, be it a replica or the old one of a deploy, must not repeat them.
  void holdMasterJobLock({
    onAcquired: launch,
    onLost: () => process.kill(process.pid, 'SIGTERM'),
  });
}

/** The collaboration server belongs to the process that serves people. */
const runsHocuspocus = env.HOCUSPOCUS_ENABLED && env.PROCESS_ROLE !== 'jobs';

if (skipCluster) {
  // Dev mode or WORKER_COUNT=0: run directly without clustering (tsx can't fork workers)
  log.info(`Running in single-process mode (pid: ${process.pid})`);

  // Start Hocuspocus if enabled
  if (runsHocuspocus) {
    log.info('Starting Hocuspocus WebSocket server...');
    const hocuspocusArgs = ['tsx', path.join(__dirname, '../../services/hocuspocus/src/main.ts')];
    const hocuspocusProcess = spawn('npx', hocuspocusArgs, {
      stdio: 'inherit',
      env: process.env,
      detached: false,
    });
    hocuspocusProcess.on('error', (error: Error) => {
      log.error(`Hocuspocus server error: ${error.message}`);
    });
    process.on('exit', () => {
      if (!hocuspocusProcess.killed) hocuspocusProcess.kill('SIGTERM');
    });
  }

  launchMasterJobs();

  await startWorker();
} else if (cluster.isPrimary) {
  // Production master process - fork workers
  log.info(`Master ${process.pid} starting ${workerCount} workers`);

  // Attach error handler to each worker when forked
  cluster.on('fork', (worker) => {
    worker.on('error', (error) => {
      // Handle IPC disconnection errors gracefully
      if ((error as NodeJS.ErrnoException).code === 'ERR_IPC_DISCONNECTED') {
        log.debug(`Worker ${worker.process.pid} IPC disconnected (expected during shutdown)`);
      } else {
        log.warn(`Worker ${worker.process.pid} error: ${error.message}`);
      }
    });
  });

  for (let i = 0; i < workerCount; i++) {
    cluster.fork();
  }

  // Start Hocuspocus WebSocket server if enabled
  let hocuspocusProcess: ReturnType<typeof spawn> | null = null;
  let isShuttingDown = false;

  const killHocuspocus = () => {
    if (hocuspocusProcess && !hocuspocusProcess.killed) {
      log.info('Killing Hocuspocus process...');
      hocuspocusProcess.kill('SIGTERM');
      // Force kill after 3 seconds if still alive
      setTimeout(() => {
        if (hocuspocusProcess && !hocuspocusProcess.killed) {
          log.warn('Force killing Hocuspocus process...');
          hocuspocusProcess.kill('SIGKILL');
        }
      }, 3000);
    }
  };

  // Ensure Hocuspocus is killed when master process exits
  process.on('exit', killHocuspocus);
  process.on('beforeExit', killHocuspocus);

  if (runsHocuspocus) {
    log.info('Starting Hocuspocus WebSocket server...');
    const hocuspocusCmd = 'npx';
    const hocuspocusArgs = ['tsx', path.join(__dirname, '../../services/hocuspocus/src/main.ts')];

    hocuspocusProcess = spawn(hocuspocusCmd, hocuspocusArgs, {
      stdio: 'inherit',
      env: process.env,
      detached: false,
    });

    hocuspocusProcess.on('error', (error: Error) => {
      log.error(`Hocuspocus server error: ${error.message}`);
    });

    hocuspocusProcess.on('exit', (code: number | null, signal: string | null) => {
      log.warn(`Hocuspocus server exited (code: ${code}, signal: ${signal})`);
      if (!isShuttingDown && code !== 0 && code !== null) {
        log.error('Hocuspocus server crashed, restarting in 2s...');
        setTimeout(() => {
          if (!isShuttingDown && env.HOCUSPOCUS_ENABLED) {
            hocuspocusProcess = spawn(hocuspocusCmd, hocuspocusArgs, {
              stdio: 'inherit',
              env: process.env,
              detached: false,
            });
          }
        }, 2000);
      }
    });
  }

  launchMasterJobs();

  const { shutdown: _shutdown, registerSignalHandlers } = createMasterShutdownHandler({
    workerTimeout: 10000,
    logger: log,
    onComplete: () => {
      isShuttingDown = true;
      killHocuspocus();
    },
  });

  cluster.on('exit', (worker, code, signal) => {
    log.warn(`Worker ${worker.process.pid} died (code: ${code}, signal: ${signal})`);
    if (!worker.exitedAfterDisconnect && !isShuttingDown) {
      log.info('Starting replacement worker');
      cluster.fork();
    }
  });

  registerSignalHandlers();
} else {
  // Worker process - run Express server
  await startWorker();
}

async function initDatabase(): Promise<void> {
  // Initialize PostgreSQL
  try {
    const { getPostgresInstance } = await import('./database/services/PostgresService.js');
    const postgresService = getPostgresInstance();
    await postgresService.init();
    log.info('PostgreSQL connected and schema synchronized');
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    log.error(`PostgreSQL initialization failed: ${err.message}`);
  }

  // Initialize Profile Service
  try {
    const { getProfileService } = await import('./services/user/ProfileService.js');
    const profileService = getProfileService();
    await profileService.init();
    log.debug('ProfileService initialized');
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    log.warn(`ProfileService init failed: ${err.message}`);
  }
}

/** Jobs every worker runs: the ones that take work from a queue claim it there. */
function launchWorkerJobs(): void {
  // Misst mit, wie schnell jedes Modell antwortet, und wärmt die Basislinie aus
  // den letzten 24 h vor. Braucht die Postgres-Init oben.
  startJob('modelLatencyRollup', startModelLatencyRollup);

  // The chat's docs index follows the live docs site, not the copy bundled
  // with this image — the two are rolled out separately (#5013).
  startJob('docsIndexRefresh', startDocsIndexRefresh);

  // Async board agent: drains the agent_tasks queue (@gruenerator delegations).
  // Safe to run in every cluster worker — claiming uses FOR UPDATE SKIP LOCKED.
  startJob('boardAgent', startBoardAgentWorker);

  // Reminds card watchers about cards due today/tomorrow (idempotent via reminded_at).
  startJob('cardDueReminder', startCardDueReminderWorker);

  // Reminds of appointments and tells projects about new and moved ones.
  // Cluster-safe: whoever claims a row sends it.
  startJob('calendarNotice', startCalendarNoticeWorker);

  // Fires due board schedules (recurring KI-Spalte runs) → enqueues agent tasks.
  // Cluster-safe: the claim advances next_run_at under FOR UPDATE SKIP LOCKED.
  startJob('boardSchedule', startBoardScheduleWorker);

  // EXPERIMENTAL: fires due standalone recurring tasks (recurring_tasks) → runs the
  // agent + delivers inline. Same cluster-safe claim pattern.
  startJob('recurringTask', startRecurringTaskWorker);

  // EXPERIMENTAL (Grünerator Friends): at most one proactive run per person,
  // friend and day, claimed in the friend_runs ledger → cluster-safe.
  startJob('friend', startFriendWorker);

  // Turns uploaded documents into vectors. Same cluster-safe claim; also
  // reclaims rows whose processing died with a previous process, which used to
  // strand them on 'processing' forever.
  startJob('documentIngest', startDocumentIngestWorker);
  // Keeps project-shared Docs/Sheets/Decks searchable in Qdrant after a quiet period
  // (per-document Redis claim; idempotent via the content hash).
  startJob('collabSearchIndex', startCollabSearchIndexWorker);
  startJob('documentMeta', startDocumentMetaWorker);
  // Draws the illustrations of new explainables. Same cluster-safe claim.
  startJob('explainableImage', startExplainableImageWorker);
  // Writes and voices queued podcasts. Same cluster-safe claim.
  startJob('podcast', startPodcastWorker);
  // Transcribes and analyses uploaded meetings. Same cluster-safe claim.
  startJob('meetings', startMeetingWorker);
  // Analyses and cuts queued KI-Schnitt projects. Same cluster-safe claim.
  startJob('videoAi', startVideoAiWorker);
  // Renders finished KI-Schnitt videos (ffmpeg, Mediathek, post texts). Same claim.
  startJob('videoAiRender', startVideoAiRenderWorker);

  // Dispatches the Content Sync workflow on its schedule — GitHub throttles the
  // cron itself (#2972). Cluster-safe: each slot is claimed once in Redis.
  startJob('contentSync', startContentSyncDispatcher);
}

/** `PROCESS_ROLE=jobs`: the queues and `/health`, no other route. */
async function runJobsWorker(): Promise<void> {
  const config = getServerConfig();
  const server = createHealthServer();

  // Before the first job: a running one is not waited for. Its claim goes stale and the
  // next process picks it up, so the container stops well within Docker's ten seconds.
  const shutdownHandler = createWorkerShutdownHandler({
    resources: [
      { shutdown: stopUsageTracking },
      { shutdown: stopModelLatencyRollup },
      redisClient,
      { shutdown: () => shutdownLangfuseTelemetry() },
    ],
    server,
    logger: log,
  });
  shutdownHandler.registerSignalHandlers();
  // The cluster master disconnects its workers before it sends them `shutdown`, so that
  // message never arrives and the master would kill them after its ten seconds.
  process.once('disconnect', () => void shutdownHandler.shutdown('disconnect'));

  await initDatabase();
  try {
    await ensureConnected();
  } catch (error) {
    log.error(`Redis connection failed: ${(error as Error).message}`);
  }
  launchWorkerJobs();

  server.listen(config.port, config.host, () => {
    log.info(
      `Jobs worker ${process.pid} answers /health on http://${config.host}:${config.port} (instance: ${CURRENT_INSTANCE})`
    );
  });
}

async function startWorker(): Promise<void> {
  startJob('memoryRecorder', startMemoryRecorder);
  if (env.PROCESS_ROLE === 'jobs') return runJobsWorker();

  const app: Express = express();
  const config = getServerConfig();
  const isDevelopment = env.NODE_ENV !== 'production';

  // Trust proxy for secure cookies behind nginx/load balancer
  app.set('trust proxy', 1);

  // First handler on purpose: whatever the product does not serve ends here.
  app.use(createProductGate(CURRENT_PRODUCT));

  // Must stay before CORS, the upload routes, the session and the Redis cache: each of them
  // would answer, or set a cookie, on the sites host before the gate could.
  if (env.SITES_HOST) {
    let assets: SiteAssets | null = null;
    try {
      assets = createSiteAssets(defaultSiteAssetPaths());
    } catch (error) {
      log.error(
        '[sites] site assets missing, the sites host answers 404 — run pnpm --filter @gruenerator/sites-design build:',
        error
      );
    }
    const origin = siteOrigin(env.SITES_HOST, config.port);
    const ownDomains = assets !== null && customDomainTarget() !== null;
    if (ownDomains) {
      startJob('customHostRefresh', startCustomHostRefresh);
      app.get(CUSTOM_DOMAIN_LIST_PATH, sitesReadLimiter, customDomainListHandler);
    }
    app.use(
      assets
        ? createSitesHostGate({
            host: env.SITES_HOST,
            origin,
            pages: createSitePagesRouter({
              assets,
              origin,
              reportEmail: env.SITES_REPORT_EMAIL ?? '',
              robots: SITE_ROBOTS,
              loadSnapshot: loadPublishedSite,
              blog: publicBlog,
              formatArticles: loadFormatArticles,
              languages: publicSiteLanguages,
              unsplashCredits,
              loadPreview: loadSitePreview,
              chatbot: {
                view: chatbotViewForHandle,
                answer: answerForHandle,
                bySlug: botPageBySlug,
                answerBot: answerForBot,
                vote: voteForHandle,
                voteBot: voteForBot,
              },
              // The web and desktop apps frame the draft preview on the overview tiles. ASCII
              // only: the list spells umlaut domains both ways, and a header carries punycode.
              previewFrameAncestors: getCorsOrigins(isDevelopment).filter((o) =>
                /^(https?|tauri):\/\/[\x21-\x7e]+$/.test(o)
              ),
              ...(ownDomains ? { customHostnameFor: customHostnameForHandle } : {}),
            }),
            limiter: sitesReadLimiter,
            robots: SITE_ROBOTS,
            ...(ownDomains ? { lookupCustomHost } : {}),
          })
        : createSitesUnavailableGate(env.SITES_HOST)
    );
  }

  // CORS configuration
  const allowedOrigins = getCorsOrigins(isDevelopment);
  const corsOptions = createCorsOptions(allowedOrigins);
  const strictCors = cors(corsOptions);
  // The Bearer-authenticated MCP endpoint is origin-agnostic: browser MCP
  // clients send Origins outside the allowlist and must still reach the
  // 401/WWW-Authenticate challenge instead of dying in the strict validator.
  // Mcp-Session-Id is not exposed: we run stateless and never issue one, and
  // spec 2026-07-28 removes the header outright.
  const mcpCors = cors({ origin: true, exposedHeaders: ['WWW-Authenticate'] });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/mcp-server')) {
      mcpCors(req, res, next);
      return;
    }
    // The MCP widget's sandbox gets read-only CORS on fonts and signed
    // thumbnails; every other origin keeps the strict allowlist.
    if (isMcpAppCorsPath(req.path) && isMcpAppSandboxOrigin(req.headers.origin)) {
      mcpAppCors(req, res, next);
      return;
    }
    // The sharepic render page (services/canvas-render) loads fonts and images
    // from its own origin, which inside the compose network is not a public
    // one (http://nginx). Its asset reads carry the service token and skip the
    // origin check; they get no CORS headers, since the page is same-origin.
    // Who may see which image is still decided by the per-job asset token.
    if (
      isRenderServiceAssetRequest(
        req.method,
        req.originalUrl,
        req.headers[CANVAS_RENDER_SERVICE_HEADER]
      )
    ) {
      next();
      return;
    }
    strictCors(req, res, next);
  });

  // Body parsing with TUS skip logic
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (shouldSkipBodyParser(req)) {
      return next();
    }
    jsonBody('50mb')(req, res, next);
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (shouldSkipBodyParser(req)) {
      return next();
    }
    express.urlencoded({ limit: '50mb', extended: true })(req, res, next);
  });

  // Response timeout
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setTimeout(config.responseTimeout);
    next();
  });

  await initDatabase();
  launchWorkerJobs();

  // Upload endpoints — registered before compression and the body parsers, so
  // `req` stays the raw byte stream and writes straight to disk. All of them
  // are IP-rate-limited and behind requireAuth: an open endpoint that writes up
  // to 500 MB per upload to disk is a standing invitation. requireAuth reads
  // req.headers only (cookie or bearer), so it works on the raw stream; the
  // CORS middleware registered further up already answers OPTIONS preflights
  // itself, so TUS's non-POST verbs are not blocked by it.
  const uploadBinaryLimiter = env.DISABLE_RATE_LIMITS
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 60,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Zu viele Uploads. Bitte versuche es später erneut.' },
      });
  // TUS counts uploads, not requests: a 500 MB file is ~100 PATCH chunks of
  // 5 MB, which would exhaust the per-upload budget on its own. Only the POST
  // that creates an upload is limited.
  const tusCreationLimiter = (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'POST') return uploadBinaryLimiter(req, res, next);
    next();
  };

  // TUS uploads for the subtitler (web, desktop, and pre-05/2026 mobile
  // binaries, which already sent a bearer token).
  const tusUploadPath = '/api/subtitler/upload';
  app.all(tusUploadPath, tusCreationLimiter, requireAuth, (req: Request, res: Response) => {
    void tusServer.handle(req, res);
  });
  app.all(
    tusUploadPath + '/*splat',
    tusCreationLimiter,
    requireAuth,
    (req: Request, res: Response) => {
      void tusServer.handle(req, res);
    }
  );

  // Plain binary upload for non-TUS clients (mobile uses expo-file-system's
  // native uploader).
  app.post(
    '/api/subtitler/upload-binary',
    uploadBinaryLimiter,
    requireAuth,
    (req: Request, res: Response) => {
      void handleBinaryUpload(req, res);
    }
  );

  // Audio uploads for the Transkription feature.
  const audioUploadPath = '/api/audio/upload';
  app.all(audioUploadPath, tusCreationLimiter, requireAuth, (req: Request, res: Response) => {
    void tusServer.handle(req, res);
  });
  app.all(
    audioUploadPath + '/*splat',
    tusCreationLimiter,
    requireAuth,
    (req: Request, res: Response) => {
      void tusServer.handle(req, res);
    }
  );

  // Generic resumable upload for any client (Mediathek web, the video editor,
  // KI-Schnitt): create + PATCH here, then POST /api/media/import-upload.
  const genericUploadPath = '/api/uploads';
  app.all(genericUploadPath, tusCreationLimiter, requireAuth, (req: Request, res: Response) => {
    void tusServer.handle(req, res);
  });
  app.all(
    genericUploadPath + '/*splat',
    tusCreationLimiter,
    requireAuth,
    (req: Request, res: Response) => {
      void tusServer.handle(req, res);
    }
  );

  // Admin-only TUS uploads for the Parteitage import. No creation limiter: the import
  // creates ~180 uploads in one run and every request is already admin-gated.
  const parteitageUploadPath = '/api/admin/parteitage/upload';
  app.all(
    parteitageUploadPath,
    requireAuth,
    requireInstanceAdminMiddleware,
    (req: Request, res: Response) => {
      void tusServer.handle(req, res);
    }
  );
  app.all(
    parteitageUploadPath + '/*splat',
    requireAuth,
    requireInstanceAdminMiddleware,
    (req: Request, res: Response) => {
      void tusServer.handle(req, res);
    }
  );

  // Compression middleware
  app.use(compression({ filter: shouldCompress, level: 6 }));

  // Security middleware (Helmet)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            'data:',
            'https://umami-f0s4w04kg4oww8cg44ssg4w8.moritz-waechter.de',
          ],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://*.unsplash.com',
            'https://umami-f0s4w04kg4oww8cg44ssg4w8.moritz-waechter.de',
          ],
          connectSrc: [
            "'self'",
            'data:',
            'blob:',

            'https://umami-f0s4w04kg4oww8cg44ssg4w8.moritz-waechter.de',
            `http://*.${PRIMARY_DOMAIN}`,
            `https://*.${PRIMARY_DOMAIN}`,
            'http://*.gruenerator.de',
            'https://*.gruenerator.de',
            'http://*.gruenerator.at',
            'https://*.gruenerator.at',
            'http://*.gruenerator.eu',
            'https://*.gruenerator.eu',
            'http://*.xn--grnerator-z2a.de',
            'https://*.xn--grnerator-z2a.de',
            'http://localhost:*',
            'http://127.0.0.1:*',
            'http://*.netzbegruenung.verdigado.net',
            'https://*.netzbegruenung.verdigado.net',
            'https://app.glitchtip.com',
            ...allowedOrigins,
          ],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'", 'blob:'],
          frameSrc: ["'self'", 'https://www.instagram.com', 'https://instagram.com'],
          reportUri: [
            'https://app.glitchtip.com/api/19466/security/?glitchtip_key=3bfeac13e8e14018a06d8f7f770f46ca',
          ],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );

  // Ensure Redis is connected before session middleware
  try {
    await ensureConnected();
    log.info('Redis connected');
  } catch (_err) {
    log.error('Redis connection failed, sessions may not persist');
  }

  // Better Auth handler (must be before express.json middleware)
  // Better Auth has its own Redis-backed rate limits for business logic, but we
  // also add an IP-based limiter here as defense-in-depth against credential
  // stuffing / brute force at the edge.
  const betterAuthIpLimiter = env.DISABLE_RATE_LIMITS
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 300,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Too many authentication requests, please try again later.' },
      });
  const { betterAuthHandler } = await import('./routes/auth/betterAuthHandler.js');

  // Hier stand bis better-auth 1.7 ein Shim auf `/api/auth/v2/mcp/authorize`,
  // der jede Anfrage auf `prompt=consent` umschrieb: 1.6 sprang ohne diesen
  // Parameter an der Zustimmungsseite vorbei, ein bösartig registrierter
  // DCR-Client konnte mit `prompt=none` still ein Token ziehen.
  //
  // 1.7 macht das selbst und besser. `/oauth2/authorize` sucht die passende
  // Zeile in `oauthConsent` und schickt zur Zustimmungsseite, sobald sie fehlt
  // oder die angefragten Scopes, Claims oder Ressourcen nicht abdeckt;
  // `prompt=none` wird dann mit `consent_required` beantwortet statt mit einem
  // Token. Der Shim erzwang die Seite dagegen bei JEDEM Durchlauf, auch beim
  // wiederholten Verbinden eines längst zugestimmten Clients.
  //
  // Er darf nicht zurückkommen: der Pfad heisst ab 1.7 `/oauth2/authorize`,
  // ein Shim auf dem alten Pfad liefe wirkungslos mit und sähe wie Schutz aus.

  app.all('/api/auth/v2/*splat', betterAuthIpLimiter, (req, res, next) => {
    if (!req.headers['x-forwarded-for'] && !req.headers['x-real-ip']) {
      req.headers['x-forwarded-for'] = req.socket.remoteAddress || '0.0.0.0';
    }
    Promise.resolve(betterAuthHandler(req, res)).catch(next);
  });

  // OAuth discovery at the ORIGIN ROOT (RFC 8414/9728) — Better Auth serves
  // these only under its basePath, but clients resolve them at the root.
  {
    // 1.7 hat `oAuthDiscoveryMetadata`/`oAuthProtectedResourceMetadata` aus
    // `better-auth/plugins` entfernt. Für den Autorisierungsserver gibt es
    // einen formgleichen Ersatz; die Ressourcen-Metadaten liefert jetzt der
    // Ressourcen-Client als Objekt, das wir selbst in eine Antwort verpacken —
    // mit ausdrücklicher Ressource und Issuer, siehe den Kopf der Helferdatei.
    const { metadataResponse, oauthProviderAuthServerMetadata } =
      await import('@better-auth/oauth-provider');
    const { mcpProtectedResourceMetadata } =
      await import('./services/auth/protectedResourceMetadata.js');
    const { MCP_RESOURCE_URL } = await import('./config/mcpServer.js');
    const { fromNodeHeaders } = await import('better-auth/node');
    const { auth } = await import('./config/betterAuth.js');
    const serveWellKnown =
      (handler: (request: globalThis.Request) => Promise<globalThis.Response>) =>
      async (req: Request, res: Response, next: NextFunction) => {
        try {
          const base = env.BETTER_AUTH_URL ?? `http://${req.headers.host ?? 'localhost'}`;
          const webReq = new globalThis.Request(`${base}${req.originalUrl}`, {
            method: 'GET',
            headers: fromNodeHeaders(req.headers),
          });
          const webRes = await handler(webReq);
          res.status(webRes.status);
          webRes.headers.forEach((value, key) => res.setHeader(key, value));
          res.send(await webRes.text());
        } catch (err) {
          next(err);
        }
      };
    // Der Helfer verlangt ein `auth` mit `api.getOAuthServerConfig`. Das
    // Plugin registriert diesen Endpunkt (Pfad
    // `/.well-known/oauth-authorization-server`), aber die Endpunkt-Typen des
    // Plugins erreichen `auth.api` nicht — siehe die Unterdrückung in
    // `config/betterAuth.ts`, die dieselbe Wurzel hat. Deshalb hier eine
    // Behauptung über genau das eine Feld statt über das ganze Objekt.
    const authWithServerConfig = auth as unknown as Parameters<
      typeof oauthProviderAuthServerMetadata
    >[0];
    app.get(
      ['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/*splat'],
      serveWellKnown(oauthProviderAuthServerMetadata(authWithServerConfig))
    );
    app.get(
      ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/*splat'],
      serveWellKnown(async () =>
        metadataResponse(await mcpProtectedResourceMetadata(auth, MCP_RESOURCE_URL))
      )
    );
  }

  // Failing requests only. The POST-to-/api/ exemption that used to sit here
  // hid every error on exactly the routes that matter most — an OAuth token
  // exchange answering `invalid_grant` left no trace at all, and neither did
  // the no-op stream this used to write to.
  app.use(
    morgan('combined', {
      skip: (_req: Request, res: Response) => res.statusCode < 400,
      stream: { write: (message: string) => log.warn(redactLinkTokens(message.trim())) },
    })
  );

  // Cache middleware
  const cacheMiddleware = createCacheMiddleware(redisClient, {
    ttl: 3600,
    excludePaths: ['/api/'],
  });
  app.use(cacheMiddleware);

  // Health check endpoint
  app.get('/health', async (_req: Request, res: Response) => {
    const { status, body } = await readProcessHealth();
    res.status(status).json(body);
  });

  // The same question for the uptime monitor, reachable from outside.
  app.get(
    '/api/health',
    createPublicHealthHandler([
      checkRedisHealth,
      async () => {
        const { getPostgresInstance } = await import('./database/services/PostgresService.js');
        return getPostgresInstance().checkHealth();
      },
    ])
  );

  // Instagram thumbnails of the Landesverbände (LvInstagramScraper). Before the
  // API routes, whose /api fallthrough would answer 404 first.
  app.use(
    `/api${LV_SOCIAL_IMAGE_PATH}`,
    express.static(LV_SOCIAL_IMAGE_DIR, {
      dotfiles: 'deny',
      fallthrough: false,
      immutable: true,
      maxAge: '30d',
      // The desktop app loads the web build from its own origin.
      setHeaders: (res) => res.set('Cross-Origin-Resource-Policy', 'cross-origin'),
    })
  );

  // Setup API routes
  await setupRoutes(app);

  // Multer configuration for video uploads
  const videoUpload = multer({
    defParamCharset: 'utf8',
    limits: {
      fileSize: 150 * 1024 * 1024, // 150MB for videos
    },
    fileFilter: (req, file, cb) => {
      const allowedMimes = ['video/mp4', 'video/quicktime', 'video/x-msvideo'];
      if (allowedMimes.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Ungültiges Dateiformat. Nur MP4, MOV und AVI sind erlaubt.'));
      }
    },
  });

  // General file upload configuration
  const generalUpload = multer({
    defParamCharset: 'utf8',
    limits: {
      fileSize: 75 * 1024 * 1024, // 75MB
    },
  });

  // Upload middleware for specific routes
  app.use('/subtitler/process', videoUpload.single('video'));
  app.use('/upload', generalUpload.single('file'));

  // Multer error handling
  app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: 'Die Datei ist zu groß.',
        });
        return;
      }
    }
    next(error);
  });

  // Static files
  const staticFilesPath = path.join(__dirname, '../web/build');

  app.use(
    '/assets',
    express.static(path.join(staticFilesPath, 'assets'), {
      maxAge: '1d',
      etag: true,
      immutable: true,
      dotfiles: 'deny',
    })
  );

  app.use(
    express.static(staticFilesPath, {
      maxAge: '1d',
      etag: true,
      index: false,
      extensions: ['html', 'js', 'css', 'png', 'jpg', 'gif', 'svg', 'ico'],
      dotfiles: 'deny',
    })
  );

  // SPA routing
  app.get('{*splat}', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      return next();
    }

    const indexPath = path.join(staticFilesPath, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      next(new Error('index.html nicht gefunden'));
    }
  });

  // Static directory for video exports
  app.use(
    '/uploads/exports',
    express.static(uploadsPath('exports'), {
      dotfiles: 'deny',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.mov') || filePath.endsWith('.MOV')) {
          res.set('Content-Type', 'video/quicktime');
        } else if (filePath.endsWith('.mp4')) {
          res.set('Content-Type', 'video/mp4');
        }
        res.set('Accept-Ranges', 'bytes');
        res.set('Cross-Origin-Resource-Policy', 'cross-origin');
        res.set('Access-Control-Allow-Origin', '*');
        res.set('Cache-Control', 'no-cache');
      },
    })
  );

  // Static directory for sharepic backgrounds
  app.use(
    '/backend-static',
    express.static(path.join(__dirname, 'public'), {
      dotfiles: 'deny',
      setHeaders: (res) => {
        res.set('Cross-Origin-Resource-Policy', 'cross-origin');
        res.set('Access-Control-Allow-Origin', '*');
        res.set('Cache-Control', 'public, max-age=86400');
      },
    })
  );

  // Request timeout
  app.use((req: Request, res: Response, next: NextFunction) => {
    req.setTimeout(config.requestTimeout);
    next();
  });

  // Sentry error capture (must be before custom error handler).
  //
  // Sentry's default only captures 5xx, which silently drops every Better Auth
  // credential / OAuth-state / JWT failure (all 4xx). Widen to also capture
  // 400/401/403 — the auth failure universe — while still excluding noisy 404s
  // and benign 422 validations. Ours rather than SDK v11's built-in capture
  // (switched off in instrument.ts): that one only sees thrown errors, not
  // errors handed to `next(err)`, and the SDK's fallback middleware ignores
  // `shouldHandleError`.
  app.use(
    (
      err: Error & {
        status?: number | string;
        statusCode?: number | string;
        output?: { statusCode?: number | string };
      },
      _req: Request,
      _res: Response,
      next: NextFunction
    ) => {
      const raw = err.statusCode ?? err.status ?? err.output?.statusCode ?? 500;
      const status = typeof raw === 'string' ? Number.parseInt(raw, 10) : raw;
      if (!Number.isFinite(status) || status >= 500 || [400, 401, 403].includes(status)) {
        Sentry.captureException(err, {
          mechanism: { type: 'auto.middleware.express', handled: false },
        });
      }
      next(err);
    }
  );

  // Error handler
  app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    const path = redactLinkTokens(req.path);
    // Prevent "Cannot set headers after they are sent" errors
    if (res.headersSent) {
      log.warn(`Error after headers sent: ${err.message} | ${req.method} ${path}`, {
        stack: err.stack,
      });
      return;
    }

    const isDev = env.NODE_ENV === 'development';
    let errorMessage = 'Bitte versuchen Sie es später erneut';
    let statusCode = isHttpError(err) ? err.status : 500;

    // 4xx are client errors (malformed JSON body, bad params, …) — noise at ERROR
    // level. Log them compactly at warn without a stack; reserve ERROR + stack for 5xx.
    if (statusCode >= 400 && statusCode < 500) {
      log.warn(
        `[GlobalErrorHandler] ${err.name}: ${err.message} | ${req.method} ${path} (${statusCode})`
      );
    } else {
      log.error(`[GlobalErrorHandler] ${err.name}: ${err.message} | ${req.method} ${path}`, {
        path,
        method: req.method,
        statusCode,
        errorCode: (err as NodeJS.ErrnoException).code,
        stack: err.stack,
      });
    }

    if (req.path.startsWith('/api/auth/v2/')) {
      log.error(`[BetterAuth] Error on ${req.path}: ${err.message}`, {
        stack: err.stack,
        query: req.query,
        params: req.params,
      });
      res.redirect('/auth/login?error=auth_failed');
      return;
    }

    if (
      err.name === 'AuthenticationError' ||
      (err.message && err.message.includes('authentication'))
    ) {
      statusCode = 401;
      errorMessage = 'Authentifizierung fehlgeschlagen. Bitte melden Sie sich erneut an.';

      if (req.accepts('html') && !req.xhr) {
        res.redirect('/auth/login');
        return;
      }
    } else if (err.message && err.message.includes('Index-Datei nicht gefunden')) {
      errorMessage =
        'Die Anwendung konnte nicht geladen werden. Bitte kontaktieren Sie den Administrator.';
    } else if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      errorMessage = 'Eine benötigte Datei wurde nicht gefunden.';
    } else if ((err as NodeJS.ErrnoException).code === 'EACCES') {
      errorMessage = 'Zugriffsfehler beim Lesen einer Datei.';
    }

    // Der Rohtext verlässt den Server nur unter NODE_ENV === 'development'
    // (`isDev`, oben) — dieselbe Bedingung, die unten schon den Stack trägt.
    // `no-raw-error-to-client` sieht die Verzweigung nicht und hat hier bis
    // hierher acht Mal ein eslint-disable verlangt, das lint-staged jedes Mal
    // wieder wegoptimiert hat (die Regel prüft nur den DIREKTEN Property-Wert).
    // Eine Variable überlebt den Hook, ein Kommentar nicht.
    const responseMessage = isDev ? err.message : errorMessage;

    res.status(statusCode).json({
      success: false,
      error: 'Ein Serverfehler ist aufgetreten',
      message: responseMessage,
      stack: isDev ? err.stack : undefined,
      errorId: `${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      errorCode: (err as NodeJS.ErrnoException).code,
      errorType: err.name,
    });
  });

  // Create HTTP server
  const server = http.createServer(config.httpOptions, app);

  // Attach realtime voice WebSocket handler
  try {
    // An upgrade never passes the product gate, which is Express middleware.
    if (isAllowed(CURRENT_PRODUCT.apiPrefixes, '/api/voice/realtime')) {
      const { attachRealtimeWebSocket } = await import('./routes/voice/realtimeHandler.js');
      attachRealtimeWebSocket(server, {
        product: CURRENT_PRODUCT,
        quota: { redis: redisClient, limit: env.DAILY_AI_REQUESTS, now: () => new Date() },
      });
      log.debug('Realtime voice WebSocket handler attached');
    }
  } catch (error) {
    log.warn(`Realtime voice WebSocket init failed: ${(error as Error).message}`);
  }

  // Socket keep-alive configuration
  server.on('connection', (socket) => {
    socket.setKeepAlive(true, config.socketKeepAliveInterval);
  });

  // Worker shutdown handler
  const shutdownHandler = createWorkerShutdownHandler({
    resources: [redisClient, { shutdown: () => shutdownLangfuseTelemetry() }].filter(Boolean),
    server,
    logger: log,
  });
  shutdownHandler.registerSignalHandlers();

  // Start server
  server.listen(config.port, config.host, () => {
    log.info(
      `Worker ${process.pid} listening on http://${config.host}:${config.port} (instance: ${CURRENT_INSTANCE})`
    );

    // Warm the research filter cache in the background (non-blocking)
    startJob('researchFilterCache', () => {
      import('./routes/research/researchController.js')
        .then(({ warmFilterCache }) => warmFilterCache())
        .catch(() => {});
    });
  });
}
