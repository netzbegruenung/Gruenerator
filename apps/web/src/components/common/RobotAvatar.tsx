import {
  getInitials,
  getRobotAvatarAlt,
  getRobotAvatarPath,
  getUserAvatarApiPath,
  shouldShowRobotAvatar,
  validateRobotId,
} from '@gruenerator/shared/avatar';
import { Avatar, AvatarImage, AvatarFallback } from '@gruenerator/ui';
import { type ReactElement } from 'react';

import { cn } from '@/utils/cn';
import { resolveApiAssetUrl } from '@/utils/platform';

interface RobotAvatarProps {
  /** Selected robot avatar id (1–13); accepts the string form from the API. Null/invalid falls back to initials. */
  robotId?: number | string | null;
  /**
   * Profile id of the person. When set, the avatar loads from their fixed
   * profile-picture URL — their own upload, or a redirect to their Friend.
   */
  userId?: string | null;
  /**
   * Only for the signed-in person: their `profile.avatar_image`. A string loads
   * the versioned URL (a change shows at once); `null` means no own picture and
   * shows the Friend directly — the unversioned URL is cached for minutes and
   * would keep showing a picture that was just removed. Omit for other people.
   */
  imageVersion?: string | null;
  /** Used to compute the initials fallback (shown while loading or on error). */
  displayName?: string | null;
  email?: string | null;
  /**
   * Intrinsic pixel size — emitted as the `width`/`height` HTML attributes so the
   * browser reserves layout space before the image arrives (prevents CLS).
   * Match it to the rendered size (e.g. 64 for `size-16`, 28 for `w-7`).
   */
  sizePx: number;
  /** Sizing/extra classes for the avatar root (e.g. `size-16`, `w-7 h-7`). */
  className?: string;
  /** Extra classes for the initials fallback (e.g. background/text color). */
  fallbackClassName?: string;
  /**
   * Above-the-fold avatars (the profile header) load eagerly with high priority;
   * everything else stays lazy so off-screen avatars never block the page.
   */
  priority?: boolean;
  /**
   * Override the alt text. Pass `""` for decorative avatars that sit directly next
   * to a visible name label (avoids the screen reader announcing it twice).
   */
  alt?: string;
}

/**
 * Shared robot-avatar renderer built on the Radix Avatar primitive — the single
 * way to render a user/member robot avatar across profile, boards and groups.
 *
 * Radix shows the initials fallback until the image successfully loads and keeps
 * it shown if the image errors — so a slow or failed avatar degrades to initials
 * instead of an empty circle. The `<img>` carries `width`/`height` (no layout
 * shift), `loading`/`fetchPriority` (lazy off-screen, eager above-the-fold) and
 * `decoding="async"`. Source assets are ~10 KB WebP (see `getRobotAvatarPath`).
 */
export function RobotAvatar({
  robotId,
  userId,
  imageVersion,
  displayName,
  email,
  sizePx,
  className,
  fallbackClassName,
  priority = false,
  alt,
}: RobotAvatarProps): ReactElement {
  const id = validateRobotId(robotId);
  const isRobot = Boolean(userId) || shouldShowRobotAvatar(robotId);
  const src =
    userId && imageVersion !== null
      ? resolveApiAssetUrl(`/api${getUserAvatarApiPath(userId, imageVersion)}`)
      : getRobotAvatarPath(id);
  const initials = getInitials(displayName ?? undefined, email ?? undefined);

  return (
    <Avatar className={cn('rounded-full', className)}>
      {isRobot && (
        <AvatarImage
          src={src}
          alt={
            alt ??
            (userId
              ? displayName
                ? `Profilbild von ${displayName}`
                : 'Profilbild'
              : getRobotAvatarAlt(id))
          }
          width={sizePx}
          height={sizePx}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          className="object-cover"
        />
      )}
      <AvatarFallback
        // Only delay the fallback when there's an image to wait for — avoids an
        // initials flash on fast loads while still surfacing it if the avatar is
        // slow/broken. For initials-only users we want it shown immediately.
        {...(isRobot ? { delayMs: 300 } : {})}
        // `primary-600` und nicht `primary-500`: die Initialen sind weiß, fett
        // und 12 px groß — das ist KEINE „große Schrift" im Sinne von WCAG
        // 1.4.3 (dafür bräuchte es 14 pt fett ≈ 18,7 px), also gilt 4,5:1.
        // Weiß auf `primary-500` (#52907a) erreicht 3,73:1, auf `primary-600`
        // (#316049) sind es 7,24:1.
        //
        // Gefunden hat das die a11y-Lane, aber erst, seit sie auf die fertige
        // Seite wartet: die Ersatzfläche steht nur, solange das Avatarbild
        // fehlt oder noch lädt. Wer kein Bild hinterlegt hat, sieht sie dauerhaft.
        className={cn('bg-primary-600 font-bold text-white', fallbackClassName)}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}

export default RobotAvatar;
