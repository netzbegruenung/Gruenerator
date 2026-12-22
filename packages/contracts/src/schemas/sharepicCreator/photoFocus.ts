/**
 * Where the people stand in a background photo, and how the photo is placed so
 * that they stay in the picture. The API finds the faces (positions only, no
 * one is identified) and writes them into the spec; the composer, which sees
 * neither pixels nor sizes, places the photo by them.
 */
import { z } from 'zod';

const share = z.number().min(0).max(1);

export const sharepicPhotoFocusSchema = z.object({
  /** The photo this was measured on: after a photo swap the old focus says nothing. */
  foto: z.string().max(200),
  /** Width / height of the photo as displayed. */
  aspekt: z.number().positive().max(20),
  /** The box around the faces that matter, as shares of the photo; absent: no face. */
  gesicht: z.object({ x: share, y: share, w: share, h: share }).optional(),
});
export type SharepicPhotoFocus = z.infer<typeof sharepicPhotoFocusSchema>;

export interface PhotoBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Stock photos reach the client resized, so their aspect may be a rounding off
 * the measured one. This much zoom keeps such a photo covering its area.
 */
const COVER_SLACK = 1.01;

/** The focus of the photo a background shows; null for another photo's or none. */
export function focusOfBackground(background: {
  filename: string;
  fokus?: SharepicPhotoFocus | undefined;
}): SharepicPhotoFocus | null {
  return background.fokus?.foto === background.filename ? background.fokus : null;
}

/** Where the faces are once the whole photo lies at `photo`. */
export function faceOnCanvas(focus: SharepicPhotoFocus, photo: PhotoBox): PhotoBox | null {
  const face = focus.gesicht;
  return face
    ? {
        x: photo.x + face.x * photo.width,
        y: photo.y + face.y * photo.height,
        width: face.w * photo.width,
        height: face.h * photo.height,
      }
    : null;
}

/**
 * The rectangle of the whole photo: it just covers `area`, with the faces as
 * near the middle of `free` (the part no text lies on) as covering allows.
 * Without a face the photo is centred.
 */
export function placePhoto(
  focus: SharepicPhotoFocus,
  area: PhotoBox,
  free: PhotoBox = area
): PhotoBox {
  const width = Math.max(area.width, area.height * focus.aspekt) * COVER_SLACK;
  const height = width / focus.aspekt;
  const face = focus.gesicht;
  const target = face ? free : area;
  const at = face ? { x: face.x + face.w / 2, y: face.y + face.h / 2 } : { x: 0.5, y: 0.5 };
  const cover = (start: number, size: number, from: number, length: number) =>
    Math.min(from, Math.max(from + length - size, start));
  return {
    x: cover(target.x + target.width / 2 - at.x * width, width, area.x, area.width),
    y: cover(target.y + target.height / 2 - at.y * height, height, area.y, area.height),
    width,
    height,
  };
}
