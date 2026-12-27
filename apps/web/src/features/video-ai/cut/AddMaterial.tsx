/** "Videos, Bilder oder Musik": more files for a finished cut. They wait under "Nicht verwendet". */
import { VIDEO_AI_LIMITS, type VideoAiProjectDto, videoAiTreeUnits } from '@gruenerator/contracts';
import { cn, useAnnouncement } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { FilePicker } from '../material/FilePicker';
import { treesText } from '../material/MaterialScreen';
import { kindOf } from '../material/useMaterial';
import { useProjectStore } from '../useProjectStore';
import {
  addMaterial,
  defaultRole,
  isActive,
  uploadMaterial,
  type UploadedMaterial,
} from '../videoAiApi';

import { accentButton, textButton } from './styles';

/** Said before the upload: a phone video takes minutes, and the answer would be the same. */
function tooMany(project: VideoAiProjectDto, files: readonly File[]): string | null {
  const { maxClips, maxAssets } = VIDEO_AI_LIMITS;
  const has = project.inputs.filter((i) => i.role === 'footage' || i.role === 'broll').length;
  const videos = files.filter((f) => kindOf(f) === 'video').length;
  if (videos > 0 && has + videos > maxClips) {
    return `Höchstens ${maxClips} Videos pro KI-Schnitt, ${has} sind schon drin.`;
  }
  const assets = project.inputs.length - has;
  return files.length > videos && assets + files.length - videos > maxAssets
    ? `Höchstens ${maxAssets} Bilder und Musikstücke pro KI-Schnitt, ${assets} sind schon drin.`
    : null;
}

export function AddMaterial({ project }: { project: VideoAiProjectDto }) {
  const { store } = useProjectStore(project);
  const [progress, setProgress] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<UploadedMaterial[]>([]);
  const add = useMutation({
    mutationFn: (files: readonly UploadedMaterial[]) =>
      addMaterial(
        project.id,
        files.map((f) => ({ mediaId: f.mediaId, role: defaultRole(f.mediaType) }))
      ),
    onSuccess: (next) => {
      setUploaded([]);
      store(next);
    },
    onError: (e) => toast.error(e.message),
  });

  const upload = async (files: File[]) => {
    const limit = tooMany(project, files);
    if (limit) {
      toast.error(limit);
      return;
    }
    const done: UploadedMaterial[] = [];
    for (const [i, file] of files.entries()) {
      const of = files.length > 1 ? ` (${i + 1} von ${files.length})` : '';
      try {
        done.push(await uploadMaterial(file, (p) => setProgress(`${file.name}${of}: ${p} %`)));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `„${file.name}“ ging nicht.`);
      }
    }
    setProgress(null);
    if (done.length === 0) return;
    // Pictures and music are free; footage has to be looked at, which costs trees.
    if (done.some((f) => f.mediaType === 'video')) setUploaded(done);
    else add.mutate(done);
  };

  const seconds = uploaded.reduce((sum, f) => sum + (f.durationSeconds ?? 0), 0);
  const looking = isActive(project.status) || add.isPending;
  const price =
    uploaded.length > 0 && !looking
      ? `${uploaded.length === 1 ? 'Ansehen' : `${uploaded.length} Dateien ansehen`} kostet ${treesText(videoAiTreeUnits(seconds))}.`
      : null;
  // It appears below everything else in the panel, minutes after the click.
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (price !== null) question.current?.scrollIntoView({ block: 'nearest' });
  }, [price]);
  useAnnouncement(
    progress !== null ? 'Wird hochgeladen …' : looking ? 'Wird angesehen …' : (price ?? '')
  );
  return (
    <div className="flex flex-col gap-2">
      <FilePicker
        onFiles={(files) => void upload(files)}
        disabled={progress !== null || looking || uploaded.length > 0}
        className={cn(accentButton, '-ml-3 min-h-11 self-start')}
      >
        <Plus className="size-4" aria-hidden />
        Videos, Bilder oder Musik
      </FilePicker>
      {(progress !== null || looking) && (
        <p className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          <span className="min-w-0 truncate">{progress ?? 'Wird angesehen …'}</span>
        </p>
      )}
      {price !== null && (
        <div
          ref={question}
          className="flex flex-wrap items-center gap-1 rounded-2xl bg-hover-alt py-2 pr-2 pl-4"
        >
          <p className="min-w-0 flex-1">{price}</p>
          <button type="button" className={textButton} onClick={() => setUploaded([])}>
            Doch nicht
          </button>
          <button type="button" className={accentButton} onClick={() => add.mutate(uploaded)}>
            Dazugeben
          </button>
        </div>
      )}
    </div>
  );
}
