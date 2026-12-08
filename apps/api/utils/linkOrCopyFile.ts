/**
 * Puts `src` at `dest` as a hard link, so both paths share one copy of the
 * bytes. Falls back to a real copy where a link is impossible (other
 * filesystem, a filesystem without links, the link limit of the inode).
 *
 * Why: a subtitler render used to land on disk three times — the export, the
 * project's `subtitled_*.mp4` and the Mediathek's `media.mp4` — and the
 * video-editor hand-off copied the original once more. On prod that was
 * ~34 GB of shared-media holding nothing but duplicates (Dec 2026).
 *
 * Safe only because nothing in the API rewrites a stored video in place: files
 * are written fresh, replaced by `rename` and removed by `unlink`, all of which
 * leave the other link untouched. Whoever starts editing a stored file in place
 * (`r+`, append, ffmpeg writing onto its own input) must copy first.
 */

import fs from 'fs/promises';

const LINK_UNSUPPORTED = new Set(['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EMLINK', 'ENOSYS']);

export async function linkOrCopyFile(src: string, dest: string): Promise<void> {
  try {
    await fs.link(src, dest);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException).code;
    if (!code || !LINK_UNSUPPORTED.has(code)) throw err;
    await fs.copyFile(src, dest);
  }
}
