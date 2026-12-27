/**
 * The files of a cut before it starts: the upload runs from the moment they
 * are picked, each on its own, so one that fails does not hold up the others.
 */
import { VIDEO_AI_HIGHLIGHT_LIMITS, VIDEO_AI_LIMITS } from '@gruenerator/contracts';
import { useRef, useState } from 'react';

import { uploadMaterial, type UploadedMaterial } from '../videoAiApi';

export const MATERIAL_ACCEPT = {
  'video/mp4': ['.mp4', '.m4v'],
  'video/quicktime': ['.mov'],
  'video/webm': ['.webm'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'audio/mpeg': ['.mp3'],
  'audio/mp4': ['.m4a'],
  'audio/wav': ['.wav'],
  'audio/ogg': ['.ogg', '.opus'],
  'audio/flac': ['.flac'],
};
export const MAX_FILE_MB = 3 * 1024;

export interface MaterialItem {
  key: string;
  title: string;
  kind: UploadedMaterial['mediaType'];
  /** Picked here; null for one an earlier project brought along. */
  file: File | null;
  /** What the tile shows: the file itself, or a still of the earlier project. */
  preview: string | null;
  /** Read from the file before the server knows it; null = not yet, or unreadable. */
  seconds: number | null;
  progress: number;
  media: UploadedMaterial | null;
  error: string | null;
}

export const kindOf = (file: File): MaterialItem['kind'] =>
  file.type.startsWith('image/') ? 'image' : file.type.startsWith('audio/') ? 'audio' : 'video';

export function useMaterial(initial: MaterialItem[] = []) {
  const [items, setItems] = useState(initial);
  const counter = useRef(0);
  const removed = useRef(new Set<string>());
  // One upload at a time: phone videos over a home connection do not get faster side by side.
  const queue = useRef(Promise.resolve());

  const patch = (key: string, next: Partial<MaterialItem>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...next } : i)));

  const upload = (key: string, file: File) => {
    queue.current = queue.current.then(async () => {
      if (removed.current.has(key)) return;
      try {
        const media = await uploadMaterial(file, (progress) => patch(key, { progress }));
        patch(key, { media, progress: 100, kind: media.mediaType });
      } catch (e) {
        patch(key, {
          error: e instanceof Error ? e.message : `„${file.name}“ konnte nicht hochgeladen werden.`,
        });
      }
    });
  };

  return {
    items,
    add: (files: readonly File[]) => {
      const added = files.map((file): MaterialItem => ({
        key: `f${++counter.current}`,
        title: file.name,
        kind: kindOf(file),
        file,
        preview: kindOf(file) === 'audio' ? null : URL.createObjectURL(file),
        seconds: null,
        progress: 0,
        media: null,
        error: null,
      }));
      setItems((list) => [...list, ...added]);
      for (const item of added) if (item.file) upload(item.key, item.file);
    },
    remove: (key: string) => {
      removed.current.add(key);
      const item = items.find((i) => i.key === key);
      if (item?.file && item.preview) URL.revokeObjectURL(item.preview);
      setItems((list) => list.filter((i) => i.key !== key));
    },
    retry: (key: string) => {
      const file = items.find((i) => i.key === key)?.file;
      if (!file) return;
      patch(key, { error: null, progress: 0 });
      upload(key, file);
    },
    setSeconds: (key: string, seconds: number) => patch(key, { seconds }),
  };
}

export type Material = ReturnType<typeof useMaterial>;

export const secondsOf = (item: MaterialItem) => item.media?.durationSeconds ?? item.seconds;

/**
 * What the files are for: one long recording is searched for clips, everything
 * else is cut into one reel. `problem` = why it cannot start, or null.
 */
export function readMaterial(items: readonly MaterialItem[]): {
  mode: 'statement' | 'highlights';
  seconds: number;
  problem: string | null;
} {
  const videos = items.filter((i) => i.kind === 'video');
  const seconds = videos.reduce((sum, i) => sum + (secondsOf(i) ?? 0), 0);
  const { maxClips, maxAssets, maxFootageSeconds } = VIDEO_AI_LIMITS;
  const long = videos.length === 1 && seconds > maxFootageSeconds;
  const problem =
    videos.length === 0
      ? 'Es fehlt noch ein Video.'
      : videos.length > maxClips
        ? `Das sind ${videos.length} Videos, möglich sind ${maxClips}.`
        : items.length - videos.length > maxAssets
          ? `Bilder und Musik: möglich sind zusammen ${maxAssets}.`
          : long && seconds > VIDEO_AI_HIGHLIGHT_LIMITS.maxFootageSeconds
            ? `Das Video ist länger als ${VIDEO_AI_HIGHLIGHT_LIMITS.maxFootageSeconds / 3600} Stunden.`
            : !long && seconds > maxFootageSeconds
              ? `Zusammen sind das ${Math.ceil(seconds / 60)} Minuten, möglich sind ${maxFootageSeconds / 60}. Ein langer Mitschnitt geht nur allein.`
              : null;
  return { mode: long ? 'highlights' : 'statement', seconds, problem };
}
