/**
 * TUS Service
 *
 * Resumable file uploads using TUS protocol with intelligent cleanup.
 */

import { randomBytes } from 'crypto';
import { createWriteStream } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';

import { MAX_AUDIO_BYTES, MAX_VIDEO_UPLOAD_BYTES } from '@gruenerator/contracts';
import { FileStore } from '@tus/file-store';
import { ERRORS, Server } from '@tus/server';
import { type Request, type Response } from 'express';

import { uploadsPath } from '../../config/uploadsRoot.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('TusService');

let isInitialized = false;
let cleanupIntervalId: ReturnType<typeof setInterval> | null = null;
let emergencyCleanupIntervalId: ReturnType<typeof setInterval> | null = null;

const TUS_UPLOAD_PATH = uploadsPath('tus-temp');

const TUS_CLEANUP_CONFIG = {
  INCOMPLETE_UPLOAD_TTL: 30 * 60 * 1000,
  PROCESSED_FILE_TTL: 4 * 60 * 60 * 1000,
  ORPHANED_METADATA_TTL: 15 * 60 * 1000,
  CLEANUP_INTERVAL: 15 * 60 * 1000,
  EMERGENCY_CLEANUP_INTERVAL: 60 * 60 * 1000,
  MAX_FILE_AGE: 24 * 60 * 60 * 1000,
} as const;

const activeUploads = new Set<string>();
const processedUploads = new Set<string>();
const promotedUploads = new Set<string>();

interface UploadMetadata {
  offset: number;
  size: number;
  metadata?: {
    filename?: string;
    [key: string]: unknown;
  };
}

interface UploadStatus {
  exists: boolean;
  hasMetadata?: boolean;
  hasVideo?: boolean;
  isComplete?: boolean;
  isIncomplete?: boolean;
  isOrphaned?: boolean;
  metadata?: UploadMetadata | null;
  error?: boolean;
}

void (async () => {
  try {
    await fs.mkdir(TUS_UPLOAD_PATH, { recursive: true });
    log.debug(`Upload directory: ${TUS_UPLOAD_PATH}`);
  } catch (err: unknown) {
    log.error(
      `Failed to create upload directory: ${err instanceof Error ? err.message : String(err)}`
    );
  }
})();

const AUDIO_UPLOAD_PATH = '/api/audio/upload';
// Generic resumable upload for any client (Mediathek, video editor, KI-Schnitt);
// same size rule as the audio mount, finished by POST /api/media/import-upload.
const GENERIC_UPLOAD_PATH = '/api/uploads';

/**
 * Who created an upload. The tus server hands its hooks a web Request whose
 * `runtime.node.req` is the Express request requireAuth already filled, so the
 * uploader comes from the session, never from a header or metadata pair the
 * client sent (a client-sent `uploader` pair is overwritten). `onUploadCreate`
 * writes it into the upload metadata, i.e. the `.json` sidecar.
 */
const UPLOADER_METADATA_KEY = 'uploader';

function authenticatedUserId(req: Request | { runtime?: unknown }): string | null {
  const node = (req as { runtime?: { node?: { req?: { user?: { id?: unknown } } } } }).runtime
    ?.node;
  const id = node?.req?.user?.id;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/** The person who created the upload; null for uploads made before the uploader was recorded. */
function getUploadOwner(status: UploadStatus): string | null {
  const owner = status.metadata?.metadata?.[UPLOADER_METADATA_KEY];
  return typeof owner === 'string' && owner.length > 0 ? owner : null;
}

const jobOwnerKey = (uploadId: string): string => `upload-owner:${uploadId}`;
// As long as the longest-lived job state (`job:<uploadId>:…`).
const JOB_OWNER_TTL_SECONDS = 24 * 60 * 60;

// Imported on use: the Redis client connects on import.
async function getRedis() {
  return (await import('../../utils/redis/index.js')).redisClient;
}

/**
 * Remembers whose job runs under an uploadId, for the status and result routes
 * that outlive the upload file. Call only after `isUploadOwnedBy`, or for an id
 * the server made itself.
 */
async function recordJobOwner(uploadId: string, userId: string): Promise<void> {
  const redis = await getRedis();
  await redis.set(jobOwnerKey(uploadId), userId, { EX: JOB_OWNER_TTL_SECONDS });
}

/**
 * Does this upload belong to this person? The one answer for every request that
 * names an uploadId. While the upload is on disk its recorded uploader decides
 * (none recorded = nobody's); once it is gone, the owner of its job does.
 */
async function isUploadOwnedBy(
  uploadId: string,
  userId: string | null | undefined
): Promise<boolean> {
  if (!userId || !/^[a-zA-Z0-9_-]+$/.test(uploadId)) return false;
  const status = await getUploadStatus(uploadId);
  if (status.error) return false;
  if (status.exists) return getUploadOwner(status) === userId;
  const redis = await getRedis();
  return (await redis.get(jobOwnerKey(uploadId))) === userId;
}
// Admin-only Parteitage import (reels up to MAX_VIDEO_UPLOAD_BYTES, any filetype).
const PARTEITAGE_UPLOAD_PATH = '/api/admin/parteitage/upload';

/**
 * `filetype` from the client-supplied Upload-Metadata creation header
 * (comma-separated `key base64value` pairs). Client-controlled, so it is only
 * trusted in the conservative direction: an absent, unparseable or non-video
 * value never grants the larger ceiling. The transcription read path
 * (voiceContractRouter/voiceController) re-checks the stored size against
 * MAX_AUDIO_BYTES for non-video files before buffering.
 */
function declaresVideoFiletype(req: { headers: { get(name: string): string | null } }): boolean {
  const header = req.headers.get('upload-metadata');
  if (!header) return false;
  for (const pair of header.split(',')) {
    const [key, value] = pair.trim().split(' ');
    if (key === 'filetype' && value) {
      try {
        return Buffer.from(value, 'base64').toString('utf8').startsWith('video/');
      } catch {
        return false;
      }
    }
  }
  return false;
}

/**
 * Shared by both TUS mount points (see server.ts). On the Transkription
 * feature's /api/audio/upload, only uploads declaring a video/* filetype get
 * the larger MAX_VIDEO_UPLOAD_BYTES ceiling — video is transcoded down to a
 * small mp3 before it reaches a provider, so its raw upload size doesn't bound
 * memory. A pure-audio upload IS the transcribed payload and gets buffered
 * whole, so everything else stays on MAX_AUDIO_BYTES. The subtitler mount
 * (/api/subtitler/upload) keeps the original ceiling for everything.
 */
const tusServer = new Server({
  path: '/api/subtitler/upload',
  datastore: new FileStore({ directory: TUS_UPLOAD_PATH }),
  maxSize: (req) => {
    // req.url is an absolute URL here (@tus/server v2 hands the callback a
    // fetch Request), so match on the parsed pathname.
    const pathname = new URL(req.url, 'http://internal').pathname;
    if (pathname.startsWith(PARTEITAGE_UPLOAD_PATH)) return MAX_VIDEO_UPLOAD_BYTES;
    if (!pathname.startsWith(AUDIO_UPLOAD_PATH) && !pathname.startsWith(GENERIC_UPLOAD_PATH)) {
      return MAX_AUDIO_BYTES;
    }
    // The ceiling matters at creation, where Upload-Metadata is present; PATCH
    // requests carry no metadata but validate against the size fixed at
    // creation, so falling back to the audio cap there is harmless.
    return declaresVideoFiletype(req) ? MAX_VIDEO_UPLOAD_BYTES : MAX_AUDIO_BYTES;
  },
  onUploadCreate: async (req, upload) => {
    const uploader = authenticatedUserId(req);
    const metadata = { ...upload.metadata };
    // Drop a client-supplied pair first: an upload without a session user must
    // not keep a forged owner.
    delete metadata[UPLOADER_METADATA_KEY];
    if (uploader) metadata[UPLOADER_METADATA_KEY] = uploader;
    return { metadata };
  },
  // GET, HEAD, PATCH and DELETE on an existing upload are for its uploader only.
  // POST creates the upload, so there is nothing to own yet.
  onIncomingRequest: async (req, uploadId) => {
    if (req.method === 'POST') return;
    if (!(await isUploadOwnedBy(uploadId, authenticatedUserId(req)))) throw ERRORS.FILE_NOT_FOUND;
  },
  respectForwardedHeaders: true,
  // `/api/subtitler/upload/<id>` instead of an absolute URL. tus-js-client
  // resolves it against its endpoint, so a web page keeps talking to its own
  // origin and the desktop shell (absolute endpoint) to the API host. Absolute,
  // a local dev server's proxy was bypassed: the browser PATCHed the API port
  // cross-origin, and this server's `Access-Control-Allow-Origin: *` is refused
  // together with the session cookie — every resumed chunk failed, 0 bytes
  // landed (10.11.2026, KI-Schnitt on :3003).
  relativeLocation: true,
  // The server's `path` option is the subtitler mount, so every upload's
  // Location would name it whichever mount created the upload. The generic mount
  // answers with its own path so a new client talks to one URL family; the older
  // mounts keep the Location shipped clients already follow.
  generateUrl: (req, { path: defaultPath, id }) => {
    const created = new URL(req.url, 'http://internal').pathname;
    const mount = created.startsWith(GENERIC_UPLOAD_PATH) ? GENERIC_UPLOAD_PATH : defaultPath;
    return `${mount}/${id}`;
  },
});

async function getUploadStatus(uploadId: string): Promise<UploadStatus> {
  try {
    const safeUploadId = path.basename(uploadId);
    const metadataPath = path.join(TUS_UPLOAD_PATH, `${safeUploadId}.json`);
    const videoPath = path.join(TUS_UPLOAD_PATH, safeUploadId);

    const [metadataExists, videoStats] = await Promise.all([
      fs
        .access(metadataPath)
        .then(() => true)
        .catch(() => false),
      fs.stat(videoPath).catch(() => null),
    ]);
    const videoExists = videoStats !== null;

    if (!metadataExists && !videoExists) {
      return { exists: false };
    }

    let metadata: UploadMetadata | null = null;
    if (metadataExists) {
      try {
        const metadataContent = await fs.readFile(metadataPath, 'utf8');
        metadata = JSON.parse(metadataContent) as UploadMetadata;
      } catch (err: unknown) {
        log.debug(
          `Metadata read error for ${uploadId}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    // Completeness comes from the bytes on disk, not the sidecar's `offset`:
    // @tus/file-store writes the sidecar once at creation and never updates
    // `offset`, so every TUS upload would read as incomplete (#5618). Only
    // handleBinaryUpload writes a final `offset`. Comparing sizes also holds
    // when the process dies between the last PATCH and any finish hook.
    const declaredSize = typeof metadata?.size === 'number' ? metadata.size : null;
    const bytesOnDisk = videoStats?.size ?? 0;

    return {
      exists: true,
      hasMetadata: metadataExists,
      hasVideo: videoExists,
      isComplete: declaredSize !== null && videoExists && bytesOnDisk >= declaredSize,
      isIncomplete: declaredSize !== null && videoExists && bytesOnDisk < declaredSize,
      isOrphaned: metadataExists && !videoExists,
      metadata,
    };
  } catch (err: unknown) {
    log.debug(
      `Upload status error for ${uploadId}: ${err instanceof Error ? err.message : String(err)}`
    );
    return { exists: false, error: true };
  }
}

async function cleanupUploadFiles(
  uploadId: string,
  reason: string = 'TTL expired'
): Promise<boolean> {
  try {
    const safeUploadId = path.basename(uploadId);
    const metadataPath = path.join(TUS_UPLOAD_PATH, `${safeUploadId}.json`);
    const videoPath = path.join(TUS_UPLOAD_PATH, safeUploadId);

    await Promise.all([
      fs.unlink(metadataPath).catch(() => {}),
      fs.unlink(videoPath).catch(() => {}),
    ]);

    activeUploads.delete(uploadId);
    processedUploads.delete(uploadId);

    log.debug(`Cleaned up ${uploadId} (${reason})`);
    return true;
  } catch (err: unknown) {
    log.debug(`Cleanup error for ${uploadId}: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

function markUploadAsProcessed(uploadId: string): void {
  activeUploads.delete(uploadId);
  processedUploads.add(uploadId);
}

function markUploadAsPromoted(uploadId: string): void {
  activeUploads.delete(uploadId);
  processedUploads.delete(uploadId);
  promotedUploads.add(uploadId);
  log.debug(`Upload ${uploadId} promoted to project storage`);
}

function isUploadPromoted(uploadId: string): boolean {
  return promotedUploads.has(uploadId);
}

async function scheduleImmediateCleanup(
  uploadId: string,
  reason: string = 'immediate'
): Promise<void> {
  if (promotedUploads.has(uploadId)) {
    log.debug(`Skipping cleanup for promoted upload: ${uploadId}`);
    return;
  }
  setTimeout(async () => {
    if (!promotedUploads.has(uploadId)) {
      await cleanupUploadFiles(uploadId, reason);
    }
  }, 5000);
}

tusServer.on('POST_CREATE', (req, upload) => {
  activeUploads.add(upload.id);
});

tusServer.on('POST_FINISH', (req, res, upload) => {
  markUploadAsProcessed(upload.id);
});

const CLEANUP_BATCH_SIZE = 10;

async function intelligentCleanup(): Promise<void> {
  try {
    const files = await fs.readdir(TUS_UPLOAD_PATH);
    const now = Date.now();
    let cleanedCount = 0;

    const uploadIds = [
      ...new Set(
        files
          .filter((file) => file !== '.gitkeep')
          .map((file) => (file.endsWith('.json') ? file.slice(0, -5) : file))
      ),
    ];

    for (let i = 0; i < uploadIds.length; i += CLEANUP_BATCH_SIZE) {
      const batch = uploadIds.slice(i, i + CLEANUP_BATCH_SIZE);

      const results = await Promise.all(
        batch.map(async (uploadId) => {
          try {
            const filePath = path.join(TUS_UPLOAD_PATH, uploadId);
            const stats = await fs.stat(filePath).catch(() => null);
            if (!stats) return false;

            const fileAge = now - stats.mtime.getTime();
            const status = await getUploadStatus(uploadId);

            if (!status.exists) return false;

            if (promotedUploads.has(uploadId)) {
              return false;
            }

            let shouldCleanup = false;
            let reason = '';

            if (status.isOrphaned && fileAge > TUS_CLEANUP_CONFIG.ORPHANED_METADATA_TTL) {
              shouldCleanup = true;
              reason = 'orphaned metadata';
            } else if (status.isIncomplete && fileAge > TUS_CLEANUP_CONFIG.INCOMPLETE_UPLOAD_TTL) {
              shouldCleanup = true;
              reason = 'incomplete upload TTL';
            } else if (
              processedUploads.has(uploadId) &&
              fileAge > TUS_CLEANUP_CONFIG.PROCESSED_FILE_TTL
            ) {
              shouldCleanup = true;
              reason = 'processed file TTL';
            } else if (fileAge > TUS_CLEANUP_CONFIG.MAX_FILE_AGE) {
              shouldCleanup = true;
              reason = 'maximum age exceeded';
            }

            if (shouldCleanup) {
              return await cleanupUploadFiles(uploadId, reason);
            }
            return false;
          } catch {
            return false;
          }
        })
      );

      cleanedCount += results.filter(Boolean).length;

      if (i + CLEANUP_BATCH_SIZE < uploadIds.length) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    if (cleanedCount > 0) log.debug(`Cleanup: ${cleanedCount} files removed`);
  } catch (err: unknown) {
    log.debug(`Cleanup error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function emergencyCleanup(): Promise<void> {
  try {
    const files = await fs.readdir(TUS_UPLOAD_PATH);
    const now = Date.now();
    let cleanedCount = 0;

    const uploadIds = [
      ...new Set(
        files
          .filter((file) => file !== '.gitkeep')
          .map((file) => (file.endsWith('.json') ? file.slice(0, -5) : file))
      ),
    ];

    for (let i = 0; i < uploadIds.length; i += CLEANUP_BATCH_SIZE) {
      const batch = uploadIds.slice(i, i + CLEANUP_BATCH_SIZE);

      const results = await Promise.all(
        batch.map(async (uploadId) => {
          try {
            if (promotedUploads.has(uploadId)) {
              return false;
            }

            const filePath = path.join(TUS_UPLOAD_PATH, uploadId);
            const stats = await fs.stat(filePath).catch(() => null);
            if (!stats) return false;

            const fileAge = now - stats.mtime.getTime();

            if (fileAge > TUS_CLEANUP_CONFIG.MAX_FILE_AGE / 2) {
              return await cleanupUploadFiles(uploadId, 'emergency');
            }
            return false;
          } catch {
            return false;
          }
        })
      );

      cleanedCount += results.filter(Boolean).length;

      if (i + CLEANUP_BATCH_SIZE < uploadIds.length) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    if (cleanedCount > 0) log.debug(`Emergency cleanup: ${cleanedCount} files removed`);
  } catch (err: unknown) {
    log.debug(`Emergency cleanup error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function getFilePathFromUploadId(uploadId: string): string {
  if (!uploadId) throw new Error('Upload ID ist erforderlich');
  if (!/^[a-zA-Z0-9_-]+$/.test(uploadId)) {
    log.warn(`Security validation failed for uploadId: ${uploadId}`);
    throw new Error('Invalid upload ID: security validation failed');
  }

  const base = path.resolve(TUS_UPLOAD_PATH);
  const resolved = path.resolve(base, uploadId);
  if (!resolved.startsWith(base + path.sep)) {
    log.warn(`Path traversal blocked for uploadId: ${uploadId}`);
    throw new Error('Invalid upload ID: security validation failed');
  }
  return resolved;
}

async function checkFileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function cleanupTusUploads(_maxAgeHours: number = 24): Promise<void> {
  await intelligentCleanup();
}

async function getOriginalFilename(uploadId: string): Promise<string> {
  const status = await getUploadStatus(uploadId);
  return status.metadata?.metadata?.filename || `video_${uploadId}.mp4`;
}

const MAX_UPLOAD_SIZE = 500 * 1024 * 1024;

/**
 * Plain binary upload endpoint for clients that can't speak the TUS protocol.
 * The mobile app streams the picked video natively via expo-file-system, which
 * only supports binary/multipart uploads — not TUS's create + PATCH-offset loop.
 * The bytes land at the same `tus-temp/<uploadId>` path the rest of the subtitler
 * pipeline (process-auto / projects / export) already reads, alongside a
 * TUS-compatible `.json` sidecar so `getUploadStatus` and cleanup treat it like
 * any other upload (it reads `size`/`metadata.filename` and compares `size`
 * with the bytes on disk). Mounted before the body parsers so `req` is the
 * raw byte stream; the file streams straight to disk (no full-file buffering).
 */
async function handleBinaryUpload(req: Request, res: Response): Promise<void> {
  const declaredSize = Number(req.headers['content-length'] ?? 0);
  if (declaredSize > MAX_UPLOAD_SIZE) {
    res.status(413).json({ error: 'Video ist zu groß. Maximal 500MB erlaubt.' });
    return;
  }

  const uploadId = randomBytes(16).toString('hex');
  const filenameHeader = req.headers['x-filename'];
  const filename =
    typeof filenameHeader === 'string' && filenameHeader.length > 0
      ? filenameHeader
      : `video_${uploadId}.mp4`;
  const videoPath = getFilePathFromUploadId(uploadId);

  let bytesWritten = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesWritten += chunk.length;
      if (bytesWritten > MAX_UPLOAD_SIZE) {
        callback(new Error('UPLOAD_TOO_LARGE'));
        return;
      }
      callback(null, chunk);
    },
  });

  try {
    await pipeline(req, counter, createWriteStream(videoPath));
  } catch (err: unknown) {
    await fs.unlink(videoPath).catch(() => {});
    if (err instanceof Error && err.message === 'UPLOAD_TOO_LARGE') {
      if (!res.headersSent) {
        res.status(413).json({ error: 'Video ist zu groß. Maximal 500MB erlaubt.' });
      }
      return;
    }
    log.error(
      `Binary upload failed for ${uploadId}: ${err instanceof Error ? err.message : String(err)}`
    );
    if (!res.headersSent) {
      res.status(500).json({ error: 'Upload fehlgeschlagen' });
    }
    return;
  }

  const uploader = (req.user as { id?: string } | undefined)?.id;
  const sidecar = {
    id: uploadId,
    size: bytesWritten,
    offset: bytesWritten,
    metadata: {
      filename,
      filetype: 'video/mp4',
      ...(uploader && { [UPLOADER_METADATA_KEY]: uploader }),
    },
    creation_date: new Date().toISOString(),
    storage: { type: 'file', path: uploadId },
  };
  await fs.writeFile(`${videoPath}.json`, JSON.stringify(sidecar), 'utf8');

  activeUploads.add(uploadId);
  log.debug(`Binary upload complete: ${uploadId} (${bytesWritten} bytes)`);
  res.status(201).json({ uploadId });
}

if (!isInitialized) {
  void intelligentCleanup();

  cleanupIntervalId = setInterval(intelligentCleanup, TUS_CLEANUP_CONFIG.CLEANUP_INTERVAL);
  emergencyCleanupIntervalId = setInterval(
    emergencyCleanup,
    TUS_CLEANUP_CONFIG.EMERGENCY_CLEANUP_INTERVAL
  );

  log.debug('Cleanup intervals configured');

  const shutdownHandler = () => {
    if (cleanupIntervalId) {
      clearInterval(cleanupIntervalId);
      if (emergencyCleanupIntervalId) clearInterval(emergencyCleanupIntervalId);
      cleanupIntervalId = null;
      emergencyCleanupIntervalId = null;
    }
  };

  process.on('SIGTERM', shutdownHandler);
  process.on('SIGINT', shutdownHandler);

  isInitialized = true;
}

export {
  tusServer,
  getUploadOwner,
  isUploadOwnedBy,
  recordJobOwner,
  handleBinaryUpload,
  getFilePathFromUploadId,
  checkFileExists,
  cleanupTusUploads,
  markUploadAsProcessed,
  markUploadAsPromoted,
  isUploadPromoted,
  scheduleImmediateCleanup,
  getUploadStatus,
  cleanupUploadFiles,
  getOriginalFilename,
};

export type { UploadStatus, UploadMetadata };
