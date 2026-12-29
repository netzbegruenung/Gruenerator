/**
 * Storage limit per account, for metered products.
 */
import { env } from '../../config/env.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';

import type { Response } from 'express';

export class StorageQuotaError extends Error {
  readonly status = 413;
  readonly statusCode = 413;
  readonly expose = true;
  /** Our own text, written for the person; safe to send. */
  readonly userMessage: string;

  constructor(limitMb: number) {
    const userMessage = `Dein Speicherplatz (${limitMb} MB) ist voll. Lösche Dateien, um Platz zu schaffen.`;
    super(userMessage);
    this.userMessage = userMessage;
    this.name = 'StorageQuotaError';
  }
}

/** For the upload handlers, which answer errors themselves. */
export function sendStorageQuotaError(error: unknown, res: Response): boolean {
  if (!(error instanceof StorageQuotaError)) return false;
  res.status(error.status).json({ success: false, message: error.userMessage });
  return true;
}

export async function assertStorageAvailable(userId: string, addBytes: number): Promise<void> {
  const postgres = getPostgresInstance();
  await postgres.ensureInitialized();
  // Trashed documents count: their files stay on disk until the purge.
  const row = await postgres.queryOne<{ used: string }>(
    'SELECT COALESCE(SUM(file_size), 0) AS used FROM documents WHERE user_id = $1',
    [userId]
  );
  if (Number(row?.used ?? 0) + addBytes > env.STORAGE_LIMIT_MB * 1024 * 1024) {
    throw new StorageQuotaError(env.STORAGE_LIMIT_MB);
  }
}
