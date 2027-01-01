/**
 * Eigenes Profilbild einer Person, getrennt von ihrem Friend.
 *
 * `profiles.avatar_image` hält den Dateinamen unter `uploads/profile-avatars`;
 * NULL heißt, das Profilbild ist der Friend (`avatar_robot_id`). Ausgeliefert
 * wird über eine feste URL je Person (`GET /api/users/:userId/avatar`), damit
 * kein Payload, der heute nur `avatar_robot_id` trägt, erweitert werden muss.
 */
import fs from 'fs';
import path from 'path';

import { DEFAULT_ROBOT_ID, getRobotAvatarPath } from '@gruenerator/core/avatar';
import sharp from 'sharp';

import { uploadsPath } from '../../config/uploadsRoot.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';

export const PROFILE_AVATAR_DIR = uploadsPath('profile-avatars');
export const PROFILE_AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_AVATAR_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const SIZE_PX = 512;

interface AvatarRow {
  avatar_image: string | null;
  avatar_robot_id: number;
}

function filePath(filename: string): string {
  // Nie einem gespeicherten Namen trauen, der aus dem Verzeichnis zeigt.
  return path.join(PROFILE_AVATAR_DIR, path.basename(filename));
}

async function removeFile(filename: string | null): Promise<void> {
  if (!filename) return;
  await fs.promises.rm(filePath(filename), { force: true });
}

async function readRow(userId: string): Promise<AvatarRow | null> {
  return getPostgresInstance().queryOne<AvatarRow>(
    'SELECT avatar_image, avatar_robot_id FROM profiles WHERE id = $1',
    [userId]
  );
}

/** Speichert das Bild als 512er WebP und ersetzt ein vorheriges. Liefert den neuen Dateinamen. */
export async function saveProfileAvatarImage(userId: string, buffer: Buffer): Promise<string> {
  await fs.promises.mkdir(PROFILE_AVATAR_DIR, { recursive: true });
  const filename = `${userId}-${Date.now()}.webp`;
  await sharp(buffer)
    .rotate()
    .resize(SIZE_PX, SIZE_PX, { fit: 'cover' })
    .webp({ quality: 85 })
    .toFile(filePath(filename));

  const previous = (await readRow(userId))?.avatar_image ?? null;
  await getPostgresInstance().query(
    'UPDATE profiles SET avatar_image = $1, updated_at = NOW() WHERE id = $2',
    [filename, userId]
  );
  await removeFile(previous);
  return filename;
}

/** Zurück zum Friend als Profilbild. */
export async function removeProfileAvatarImage(userId: string): Promise<void> {
  const previous = (await readRow(userId))?.avatar_image ?? null;
  if (!previous) return;
  await getPostgresInstance().query(
    'UPDATE profiles SET avatar_image = NULL, updated_at = NOW() WHERE id = $1',
    [userId]
  );
  await removeFile(previous);
}

export type ProfileAvatarSource = { kind: 'image'; path: string } | { kind: 'friend'; url: string };

/**
 * Was unter der festen URL einer Person ausgeliefert wird. Ohne Profilzeile
 * (etwa der Board-Bot, `GRUENERATOR_BOT_USER_ID`) gibt es den Standard-Friend,
 * nie ein 404 — sonst stünden dort Initialen statt einer Figur.
 */
export async function resolveProfileAvatar(userId: string): Promise<ProfileAvatarSource> {
  const row = await readRow(userId);
  if (!row) return { kind: 'friend', url: getRobotAvatarPath(DEFAULT_ROBOT_ID) };
  if (row.avatar_image) {
    const target = filePath(row.avatar_image);
    try {
      await fs.promises.access(target);
      return { kind: 'image', path: target };
    } catch {
      // Datei fehlt (Volume verloren o. Ä.) — lieber der Friend als ein Loch.
    }
  }
  return { kind: 'friend', url: getRobotAvatarPath(row.avatar_robot_id) };
}
