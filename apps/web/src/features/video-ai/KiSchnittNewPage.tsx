/**
 * /studio/ki-schnitt — pick the files, then say what the reel should be. The
 * upload starts with the first file; there is nothing to choose before that.
 */
import { type VideoAiProjectDto, videoAiProjectDtoSchema } from '@gruenerator/contracts';
import { useIsNarrowerThan } from '@gruenerator/ui';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { MaterialScreen } from './material/MaterialScreen';
import { type MaterialItem, useMaterial } from './material/useMaterial';
import { StartScreen } from './StartScreen';
import { stillUrl } from './videoAiApi';

import ErrorBoundary from '@/components/ErrorBoundary';
import { useDocumentTitle } from '@/components/hooks/useDocumentTitle';
import { videoStartFiles } from '@/features/video/videoStartState';

/** Router state of "Material ändern". */
export interface ChangeMaterialState {
  changeMaterialOf: VideoAiProjectDto;
}

function projectToChange(state: unknown): VideoAiProjectDto | null {
  if (typeof state !== 'object' || state === null || !('changeMaterialOf' in state)) return null;
  return videoAiProjectDtoSchema.safeParse(state.changeMaterialOf).data ?? null;
}

function itemsOf(project: VideoAiProjectDto): MaterialItem[] {
  return project.inputs.map((input) => {
    const kind =
      input.role === 'footage' || input.role === 'broll'
        ? 'video'
        : input.role === 'audio'
          ? 'audio'
          : 'image';
    const seconds = input.durationSeconds ?? null;
    return {
      key: input.id,
      title: input.title,
      kind,
      file: null,
      preview: project.analysedClipIds?.includes(input.id) ? stillUrl(project.id, input.id) : null,
      seconds,
      progress: 100,
      media: {
        mediaId: input.mediaId,
        mediaType: kind,
        title: input.title,
        durationSeconds: seconds,
      },
      error: null,
    };
  });
}

function KiSchnittNew() {
  useDocumentTitle('KI-Schnitt – Grünerator');
  const navigate = useNavigate();
  const location = useLocation();
  const root = useRef<HTMLDivElement>(null);
  const compact = useIsNarrowerThan(root, 900);

  const [replaces] = useState(() => projectToChange(location.state));
  const material = useMaterial(replaces ? itemsOf(replaces) : []);
  const [atStart, setAtStart] = useState(false);
  const add = (files: File[]) => {
    setAtStart(false);
    material.add(files);
  };

  // Files picked on /video arrive as router state: upload them right away, once.
  const [videoStart] = useState(() => videoStartFiles(location.state));
  const videoStartHandled = useRef(false);
  useEffect(() => {
    if (!videoStart || videoStartHandled.current) return;
    videoStartHandled.current = true;
    add(videoStart.videoStartFiles);
    void navigate(location.pathname, { replace: true, state: null });
  });

  const picked = material.items.length;
  return (
    <div ref={root} className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
      {picked > 0 && !atStart ? (
        <MaterialScreen
          material={material}
          replaces={replaces}
          onBack={() => setAtStart(true)}
          compact={compact}
        />
      ) : (
        <StartScreen
          onFiles={add}
          compact={compact}
          waiting={picked}
          onResume={() => setAtStart(false)}
        />
      )}
    </div>
  );
}

export default function KiSchnittNewPage() {
  return (
    <ErrorBoundary>
      <KiSchnittNew />
    </ErrorBoundary>
  );
}
