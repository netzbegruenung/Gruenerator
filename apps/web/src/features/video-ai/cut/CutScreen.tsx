/**
 * The cut on one screen with two zoom levels: the whole reel with the
 * conversation, title and clips beside it, or one open scene with its text.
 * The player, the field for changes and the history stay where they are.
 */
import { type VideoAiOp, type VideoAiProjectDto } from '@gruenerator/contracts';
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useAnnouncement,
  useConfirm,
  useIsNarrowerThan,
} from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Minus,
  MoreVertical,
  Undo2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { ClipPager, ClipRatings } from '../ClipPager';
import { formatTime } from '../format';
import { usePreviewPlayer } from '../previewPlayer';
import { ProjectHeader, stepPath } from '../ProjectHeader';
import { useProjectStore } from '../useProjectStore';
import { createRender, handOff } from '../videoAiApi';

import { AddMaterial } from './AddMaterial';
import { ClipsPanel } from './ClipsPanel';
import { Composer } from './Composer';
import { ChangeList, Conversation, type LooseRound } from './Conversation';
import { HistoryButtons } from './History';
import { SceneStage } from './SceneStage';
import { reelSeconds, sceneAt, sceneViews, sentenceAt } from './sceneView';
import { SentenceList } from './SentenceList';
import { logoMode, StylePanel } from './StylePanel';
import { iconButton, line, textButton } from './styles';
import { useCut } from './useCut';

const TABS = [
  { id: 'gespraech', label: 'Gespräch' },
  { id: 'stil', label: 'Stil' },
  { id: 'clips', label: 'Clips' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** Below this the two columns stack and the phone layout applies. */
const COMPACT_PX = 900;

const scroller =
  'relative min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] max-md:px-3';

export function CutScreen({
  project,
  step = 'schnitt',
}: {
  project: VideoAiProjectDto;
  /** "Material" is this screen with the clips open: the files belong to the cut. */
  step?: 'schnitt' | 'material';
}) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const root = useRef<HTMLDivElement>(null);
  const compact = useIsNarrowerThan(root, COMPACT_PX);
  const { scope, store, baseVersion, refetch } = useProjectStore(project);
  const cut = useCut(project);

  const [tab, setTab] = useState<TabId>(step === 'material' ? 'clips' : 'gespraech');
  const [shownStep, setShownStep] = useState(step);
  if (shownStep !== step) {
    setShownStep(step);
    setTab(step === 'material' ? 'clips' : 'gespraech');
  }
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [loose, setLoose] = useState<LooseRound[]>([]);
  // The editor has its own copy; the person hears that once before changing this one.
  const [mayDiffer, setMayDiffer] = useState(false);

  const scenes = sceneViews(project);
  const open = scenes.find((s) => s.id === openId) ?? null;
  const frame = useRef<HTMLIFrameElement>(null);
  const player = usePreviewPlayer(
    frame,
    project.id,
    project.version ?? 1,
    open && !open.out ? { start: open.start, end: open.end } : null
  );
  const total = reelSeconds(scenes);
  const active = open ?? sceneAt(scenes, player.time);
  const inOpen = open ? scenes.indexOf(open) : -1;

  const guarded = async (action: () => void) => {
    if (project.handedOff && !mayDiffer) {
      const ok = await confirm({
        title: 'Hier weiterschneiden?',
        description:
          'Im Video-Editor liegt schon eine eigene Fassung. Sie bleibt, wie sie ist, und bekommt die Änderungen von hier nicht mit.',
        confirmLabel: 'Weiterschneiden',
        variant: 'default',
      });
      if (!ok) return;
      setMayDiffer(true);
    }
    action();
  };
  const apply = (ops: VideoAiOp[]) => void guarded(() => cut.apply(ops));

  const jump = (scene: (typeof scenes)[number]) => {
    if (!scene.out) player.seek(scene.start);
  };
  const openScene = (scene: (typeof scenes)[number]) => {
    setSelected(null);
    setOpenId(scene.id);
    if (!scene.out) player.seek(scene.start);
  };
  const closeScene = () => {
    setSelected(null);
    setOpenId(null);
  };

  const send = (feedback: string) => {
    const sceneId = open?.id ?? null;
    const at = open?.sentences.find((s) => s.unitId === selected)?.outStart ?? null;
    void guarded(() => {
      const after = project.conversation?.length ?? 0;
      const running: LooseRound = { after, sceneId, feedback, reply: null };
      setLoose((list) => [...list, running]);
      const settle = (reply: string | null) =>
        setLoose((list) =>
          reply === null
            ? list.filter((r) => r !== running)
            : list.map((r) => (r === running ? { ...r, reply } : r))
        );
      cut.round.mutate(
        { feedback, sceneId, times: at === null ? [] : [at] },
        {
          onSuccess: ({ project: next, reply }) => {
            setDraft('');
            // A stored round shows itself; one that changed nothing exists only here.
            settle((next.conversation?.length ?? 0) > after ? null : reply);
          },
          onError: (error) => settle(error.message),
        }
      );
    });
  };
  const running = cut.round.isPending;
  useAnnouncement(running ? 'Wird geändert …' : (cut.round.data?.reply ?? ''));
  useAnnouncement(cut.round.error?.message ?? '', 'assertive');

  const toEditor = useMutation({
    scope,
    mutationFn: () => handOff(project.id),
    onSuccess: (next) => {
      store(next);
      void navigate(`/studio/videoeditor?ki=${project.id}&v=${next.version ?? 1}`);
    },
    onError: (error) => toast.error(error.message),
  });
  const openEditor = () => toEditor.mutate();

  // "Fertig" starts the video, so it is on its way while the person writes the post.
  const finish = useMutation({
    scope,
    mutationFn: async () => {
      const version = baseVersion();
      const known = project.renders?.find((r) => r.version === version);
      if (!known || known.status === 'failed' || known.status === 'cancelled') {
        await createRender(project.id, version);
        await refetch();
      }
    },
    onError: (error) => toast.error(error.message),
    onSuccess: () => void navigate(stepPath(project.slugSuffix, 'teilen')),
  });

  const suggestions = open
    ? [
        ...(open.out ? [] : ['Kürzer']),
        ...(open.sentences.some((s) => s.outStart !== null && s.takes.length > 0)
          ? ['Anderer Take']
          : []),
      ]
    : tab === 'gespraech'
      ? ['Kürzer', ...(logoMode(project) === 'aus' ? [] : ['Logo weg']), 'Anderer Titel']
      : [];

  // In an open scene the conversation is out of sight, so its last answer shows here.
  const lastRound = project.conversation?.filter((r) => r.sceneId === openId).at(-1) ?? null;
  const lastLoose = loose.at(-1);
  const answer =
    open && lastLoose?.sceneId === openId && lastLoose.after >= (project.conversation?.length ?? 0)
      ? { reply: lastLoose.reply ?? 'Wird geändert …', changes: [] }
      : open
        ? lastRound
        : null;

  const history = <HistoryButtons project={project} cut={cut} />;
  const done = (
    <Button
      className="h-11 rounded-xl px-4 text-base font-bold md:px-[22px]"
      disabled={finish.isPending}
      onClick={() => finish.mutate()}
    >
      Fertig
    </Button>
  );
  const actions = compact ? (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Mehr" className={iconButton}>
            <MoreVertical className="size-5" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={openEditor}>Video-Editor</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {done}
    </>
  ) : (
    <>
      {project.parentProjectId && (
        <ClipPager parentId={project.parentProjectId} currentId={project.id} />
      )}
      {history}
      <button
        type="button"
        className={cn(textButton, 'mx-1.5 min-h-11')}
        disabled={toEditor.isPending}
        onClick={openEditor}
      >
        Video-Editor
      </button>
      {done}
    </>
  );

  const sceneButton = cn(textButton, 'min-h-10');
  const liveScenes = scenes.filter((s) => !s.out).length;
  const moveScene = (direction: 'earlier' | 'later') => {
    if (open) apply([{ kind: 'move_scene', sceneId: open.id, direction }]);
  };

  // On a phone the open scene takes over the top row.
  const sceneBar = open && (
    <div
      className={cn(
        'flex flex-none items-center gap-1',
        compact
          ? 'px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5'
          : cn('border-b pb-2', line)
      )}
    >
      <button
        type="button"
        aria-label="Zurück zum ganzen Reel"
        className={iconButton}
        onClick={closeScene}
      >
        <ArrowLeft className="size-5" aria-hidden />
      </button>
      <h2
        className={cn(
          'm-0 min-w-0 truncate font-semibold',
          compact ? 'text-[17px]' : 'text-[22px]'
        )}
      >
        {open.name}
      </h2>
      <span className="flex-1 pl-1 text-muted-foreground tabular-nums">
        {open.out ? 'raus' : formatTime(open.duration)}
      </span>
      {scenes.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Vorige Szene"
            className={iconButton}
            disabled={inOpen === 0}
            onClick={() => openScene(scenes[inOpen - 1])}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Nächste Szene"
            className={iconButton}
            disabled={inOpen === scenes.length - 1}
            onClick={() => openScene(scenes[inOpen + 1])}
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </>
      )}
    </div>
  );

  return (
    <div ref={root} className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
      {compact && sceneBar ? (
        sceneBar
      ) : (
        <ProjectHeader project={project} current={step} compact={compact} actions={actions} />
      )}
      <div className={cn('flex min-h-0 flex-1', compact ? 'flex-col' : 'gap-5 pr-5 pb-5 pl-2')}>
        <SceneStage
          project={project}
          frame={frame}
          player={player}
          scenes={scenes}
          active={active}
          total={total}
          open={open !== null}
          compact={compact}
          onJump={jump}
          onOpen={openScene}
          tools={history}
        />
        <section
          aria-label="Bearbeiten"
          className={cn('flex min-h-0 flex-col', compact ? 'flex-1' : 'w-[440px] flex-none')}
        >
          {open ? (
            <>
              {!compact && sceneBar}
              <div className={cn(scroller, 'pt-3.5 pb-5')}>
                <SentenceList
                  key={open.id}
                  scene={open}
                  time={player.time}
                  selected={selected}
                  onSelect={(unitId) => {
                    setSelected(unitId);
                    const start = open.sentences.find((s) => s.unitId === unitId)?.outStart;
                    if (typeof start === 'number') player.seek(start);
                  }}
                  onPlayFrom={(seconds) => {
                    player.seek(seconds);
                    if (!player.playing) player.toggle();
                  }}
                  apply={apply}
                />
              </div>
              <div className="flex-none max-md:px-3">
                {answer && (
                  <div className="mb-1.5 max-h-40 overflow-y-auto rounded-2xl bg-primary-50 py-2 pr-1.5 pl-3.5 text-[17px] dark:bg-hover-alt">
                    <p>{answer.reply}</p>
                    <ChangeList
                      changes={answer.changes}
                      onChange={(c) => void guarded(() => cut.setChange(c))}
                    />
                  </div>
                )}
                {scenes.length > 1 && (
                  <div className="flex flex-wrap gap-1 pb-2">
                    <button
                      type="button"
                      className={sceneButton}
                      disabled={inOpen === 0}
                      onClick={() => moveScene('earlier')}
                    >
                      <ArrowLeft className="size-4" aria-hidden />
                      Szene früher
                    </button>
                    <button
                      type="button"
                      className={sceneButton}
                      disabled={inOpen === scenes.length - 1}
                      onClick={() => moveScene('later')}
                    >
                      <ArrowRight className="size-4" aria-hidden />
                      Szene später
                    </button>
                    {(open.canReturn || !open.out) && (
                      <button
                        type="button"
                        className={sceneButton}
                        disabled={!open.out && liveScenes === 1}
                        onClick={() =>
                          apply([
                            { kind: 'set_scene_enabled', sceneId: open.id, enabled: open.out },
                          ])
                        }
                      >
                        {open.out ? (
                          <Undo2 className="size-4" aria-hidden />
                        ) : (
                          <Minus className="size-4" aria-hidden />
                        )}
                        {open.out ? 'Zurückholen' : 'Szene raus'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <Tabs
              value={tab}
              onValueChange={(value) => setTab(value as TabId)}
              className="min-h-0 flex-1 gap-0"
            >
              <TabsList
                variant="line"
                aria-label="Bearbeiten"
                className={cn(
                  'h-auto w-full flex-none justify-start gap-[26px] border-b max-md:px-4 group-data-[orientation=horizontal]/tabs:h-auto',
                  line
                )}
              >
                {TABS.map(({ id, label }) => (
                  <TabsTrigger
                    key={id}
                    value={id}
                    className="min-h-[46px] flex-none rounded-none border-0 px-0 text-[17px] font-normal after:bg-primary-500 data-[state=active]:font-bold group-data-[orientation=horizontal]/tabs:after:bottom-[-1px] group-data-[orientation=horizontal]/tabs:after:h-[3px]"
                  >
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="gespraech" className={cn(scroller, 'pt-[22px] pb-[18px]')}>
                <Conversation
                  project={project}
                  scenes={scenes}
                  loose={loose}
                  onChange={(c) => void guarded(() => cut.setChange(c))}
                />
                {project.parentProjectId && (
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <ClipRatings parentId={project.parentProjectId} currentId={project.id} />
                    {compact && (
                      <ClipPager parentId={project.parentProjectId} currentId={project.id} />
                    )}
                  </div>
                )}
              </TabsContent>
              <TabsContent value="stil" className={cn(scroller, 'px-1 pt-6 pb-5')}>
                <StylePanel project={project} apply={apply} />
              </TabsContent>
              <TabsContent value="clips" className={cn(scroller, 'pt-6 pb-5')}>
                <ClipsPanel
                  project={project}
                  atUnit={
                    (active && sentenceAt(active, player.time)?.unitId) ??
                    project.edl?.segments[0].unitId ??
                    ''
                  }
                  apply={apply}
                  addMaterial={<AddMaterial project={project} />}
                />
              </TabsContent>
            </Tabs>
          )}
          <Composer
            scope={open ? `Nur ${open.name}` : 'Ganzes Reel'}
            inScene={open !== null}
            suggestions={suggestions}
            draft={draft}
            setDraft={setDraft}
            running={running}
            onSend={send}
          />
        </section>
      </div>
    </div>
  );
}
