/** Files on the left, what the reel should be on the right; the upload runs meanwhile. */
import {
  type VideoAiProjectDto,
  videoAiHighlightTreeUnits,
  videoAiTreeUnits,
} from '@gruenerator/contracts';
import { Button, cn, Textarea, useAnnouncement } from '@gruenerator/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { accentButton, primaryButton } from '../cut/styles';
import { KeytermsField, useKeyterms } from '../KeytermsField';
import { ScreenHeader } from '../ProjectHeader';
import { createProject, defaultRole, projectsQueryKey, removeProject } from '../videoAiApi';

import { FilePicker } from './FilePicker';
import { MaterialTile } from './MaterialTile';
import { type Material, readMaterial } from './useMaterial';

const LENGTHS = [
  { seconds: null, label: 'Auto' },
  { seconds: 30, label: '30 s' },
  { seconds: 60, label: '60 s' },
  { seconds: 90, label: '90 s' },
] as const;
const TOPIC_MAX = 500;

export const treesText = (units: number) =>
  `${(units / 100).toLocaleString('de-DE')} ${units === 100 ? 'Baum' : 'Bäume'}`;

export function MaterialScreen({
  material,
  replaces,
  onBack,
  compact,
}: {
  material: Material;
  /** The project this is a second try of; it goes to the trash once the new one runs. */
  replaces: VideoAiProjectDto | null;
  onBack: () => void;
  compact: boolean;
}) {
  const id = useId();
  const count = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState(replaces?.brief.topic ?? '');
  const [length, setLength] = useState<number | null>(replaces?.brief.target?.maxSeconds ?? null);
  const keyterms = useKeyterms(replaces?.brief.keyterms?.join(', '));

  const { items } = material;
  const { mode, seconds, problem } = readMaterial(items);
  const videos = items.filter((i) => i.kind === 'video').length;
  const open = items.filter((i) => !i.media);
  const failed = open.some((i) => i.error);

  const start = useMutation({
    mutationFn: () =>
      createProject({
        ...(mode === 'highlights' ? { mode } : {}),
        inputs: items.flatMap(({ media }) =>
          media ? [{ mediaId: media.mediaId, role: defaultRole(media.mediaType) }] : []
        ),
        ...keyterms.body,
        ...(topic.trim() ? { topic: topic.trim() } : {}),
        ...(length !== null && mode === 'statement' ? { targetSeconds: length } : {}),
      }),
    onSuccess: async (created) => {
      if (replaces) await removeProject(replaces.id).catch(() => null);
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey });
      void navigate(`/studio/ki-schnitt/${created.slugSuffix}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const price =
    mode === 'highlights'
      ? `${treesText(videoAiHighlightTreeUnits(seconds))}, dazu jeder Clip, den du schneidest`
      : treesText(videoAiTreeUnits(seconds));
  const note =
    problem ??
    (failed
      ? 'Eine Datei fehlt noch. Lade sie nochmal hoch oder nimm sie raus.'
      : open.length > 0
        ? 'Wird hochgeladen …'
        : price);
  useAnnouncement(items.length > 0 ? note : '');

  return (
    <>
      <ScreenHeader title="Neuer Schnitt" current="material" compact={compact} onBack={onBack} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            'mx-auto flex w-full max-w-[1280px]',
            compact ? 'flex-col gap-8 px-5 pt-3 pb-8' : 'items-start gap-14 px-8 pt-6 pb-10'
          )}
        >
          <section aria-labelledby={`${id}-files`} className="min-w-0 flex-[2_1_0]">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2
                ref={count}
                tabIndex={-1}
                id={`${id}-files`}
                className="m-0 text-[26px] font-semibold outline-none"
              >
                {videos === 1 ? '1 Video' : `${videos} Videos`}
              </h2>
              <FilePicker onFiles={material.add} className={cn(accentButton, 'min-h-11')}>
                <Plus className="size-4" aria-hidden />
                Hinzufügen
              </FilePicker>
            </div>
            <ul
              className={cn('grid gap-x-4 gap-y-[22px]', compact ? 'grid-cols-3' : 'grid-cols-4')}
            >
              {items.map((item) => (
                <MaterialTile
                  key={item.key}
                  item={item}
                  material={material}
                  onRemove={() => {
                    // The button goes with its tile: the focus moves to the new count.
                    count.current?.focus();
                    material.remove(item.key);
                  }}
                />
              ))}
            </ul>
          </section>

          <section
            aria-label="Auftrag"
            className={cn(
              'flex min-w-0 flex-col gap-[30px]',
              !compact && 'flex-[1_1_0] rounded-[28px] bg-hover-alt p-8'
            )}
          >
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-topic`} className="font-bold">
                Worum geht’s?
              </label>
              <Textarea
                id={`${id}-topic`}
                rows={4}
                maxLength={TOPIC_MAX}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Zum Beispiel: queeres Leben auf dem Land, locker und kurz"
                className="rounded-[14px] bg-background px-4 py-3 text-base md:text-base"
              />
            </div>
            <KeytermsField {...keyterms.field} />
            {mode === 'statement' && (
              <div role="group" aria-labelledby={`${id}-length`} className="flex flex-col gap-2">
                <span id={`${id}-length`} className="font-bold">
                  Länge
                </span>
                <div
                  className={cn(
                    'grid grid-cols-4 rounded-[14px] p-1',
                    compact ? 'bg-hover-alt' : 'bg-background'
                  )}
                >
                  {LENGTHS.map(({ seconds: s, label }) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={length === s}
                      onClick={() => setLength(s)}
                      className="min-h-11 cursor-pointer rounded-[10px] aria-pressed:bg-primary-600 aria-pressed:font-bold aria-pressed:text-white"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-col gap-2.5">
              <Button
                className={cn(primaryButton, 'w-full')}
                disabled={problem !== null || open.length > 0 || start.isPending}
                onClick={() => {
                  if (keyterms.check()) start.mutate();
                }}
              >
                {start.isPending && (
                  <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
                )}
                {mode === 'highlights' ? 'Clips finden' : 'Schnitt starten'}
              </Button>
              <p className="text-center text-[15px] text-muted-foreground">{note}</p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
