import { type ConventionSpeechPublic, type SubtitleWord } from '@gruenerator/contracts';
import { useSpeechDetail } from '@gruenerator/shared/parteitage';
import {
  formatSpeechDuration,
  SEAT_TYPE_LABEL,
  seatTypeOfPlace,
  sentenceAt,
  speechDisplayPlace,
  speechKeywords,
  speechPersonName,
  transcriptParagraphs,
} from '@gruenerator/shared/utils';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useAnnouncement,
} from '@gruenerator/ui';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  HiArrowDownTray,
  HiChevronDown,
  HiMagnifyingGlass,
  HiOutlineFilm,
  HiOutlineLanguage,
  HiOutlinePencilSquare,
} from 'react-icons/hi2';
import { Link } from 'react-router-dom';

interface SpeechDetailProps {
  speech: ConventionSpeechPublic | null;
  onClose: () => void;
}

export function SpeechDetail({ speech, onClose }: SpeechDetailProps) {
  return (
    <Dialog open={speech !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-5xl gap-0 overflow-y-auto bg-background-pure p-0 sm:max-w-5xl md:overflow-hidden">
        {speech ? <SpeechDetailBody speech={speech} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function speechFacts(speech: ConventionSpeechPublic): string[] {
  const place = speechDisplayPlace(speech);
  return [
    place !== null ? `Platz ${place}, ${SEAT_TYPE_LABEL[seatTypeOfPlace(place)]}` : null,
    speech.dayLabel,
    `${formatSpeechDuration(speech.durationS)} Min.`,
  ].filter((part): part is string => part !== null);
}

function SpeechDetailBody({ speech }: { speech: ConventionSpeechPublic }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const downloadUrl = `${speech.reelUrl}${speech.reelUrl.includes('?') ? '&' : '?'}download=1`;
  const id = encodeURIComponent(speech.id);
  const keywords = speechKeywords(speech.analysis.signatur);
  // Where the video stood when the menu opened: the editor starts there.
  const [editorStart, setEditorStart] = useState(0);
  const editorAb =
    Number.isFinite(editorStart) && editorStart >= 1
      ? `&ab=${Math.round(editorStart * 10) / 10}`
      : '';

  const seek = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seconds;
    void video.play().catch(() => undefined);
  };

  return (
    <div className="grid md:max-h-[calc(100dvh-2rem)] md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <video
        ref={videoRef}
        controls
        playsInline
        preload="metadata"
        poster={speech.posterUrl}
        src={speech.previewUrl ?? speech.reelUrl}
        className="aspect-[9/16] max-h-[45dvh] w-full bg-black object-contain max-md:sticky max-md:top-0 max-md:z-10 md:h-full md:max-h-none"
      >
        <track
          kind="captions"
          srcLang="de"
          label="Deutsch"
          src={`/api/parteitage/reden/${id}/untertitel.vtt`}
          default
        />
      </video>

      <div className="flex min-h-0 flex-col md:overflow-hidden">
        <div className="flex flex-col gap-sm border-b border-grey-200 p-md pr-12 dark:border-grey-700">
          <DialogHeader className="gap-1 text-left">
            <DialogTitle className="text-xl font-bold text-foreground-heading">
              {speechPersonName(speech)}
            </DialogTitle>
            <DialogDescription className="text-sm text-foreground-muted">
              {speech.kv}
            </DialogDescription>
          </DialogHeader>
          <ul className="m-0 flex list-none flex-wrap gap-x-md gap-y-0.5 p-0 text-sm text-foreground tabular-nums">
            {speechFacts(speech).map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
          {speech.deliveredBy ? (
            <p className="m-0 text-sm text-foreground-muted">
              Vorgetragen von {speech.deliveredBy}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-sm">
            <DropdownMenu
              onOpenChange={(open) => {
                if (open) setEditorStart(videoRef.current?.currentTime ?? 0);
              }}
            >
              <DropdownMenuTrigger asChild>
                <Button variant="brand" size="brand-sm" className="h-10">
                  <HiOutlinePencilSquare aria-hidden="true" />
                  Bearbeiten
                  <HiChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem asChild>
                  <Link to={`/studio/videoeditor?parteitagRede=${id}${editorAb}`}>
                    <HiOutlineFilm aria-hidden="true" />
                    Im Editor schneiden
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to={`/studio/video?parteitagRede=${id}`}>
                    <HiOutlineLanguage aria-hidden="true" />
                    Nur untertiteln
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button asChild variant="brand-outline" size="brand-sm" className="size-10 p-0">
              <a href={downloadUrl} download aria-label="Herunterladen" title="Herunterladen">
                <HiArrowDownTray aria-hidden="true" />
              </a>
            </Button>
          </div>
          {speech.topic || keywords.length > 0 ? (
            <ul
              aria-label="Thema und prägende Wörter"
              className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0"
            >
              {speech.topic ? (
                <li className="rounded-full bg-primary-100 px-2.5 py-0.5 text-xs font-medium text-primary-800 dark:bg-primary-900 dark:text-primary-100">
                  {speech.topic}
                </li>
              ) : null}
              {keywords.map((word) => (
                <li
                  key={word}
                  className="rounded-full border border-grey-300 px-2.5 py-0.5 text-xs text-foreground-muted dark:border-grey-600"
                >
                  {word}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <Transcript speechId={speech.id} videoRef={videoRef} onSeek={seek} />
      </div>
    </div>
  );
}

function highlight(text: string, query: string) {
  if (!query) return text;
  const lower = text.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  let at = lower.indexOf(query, from);
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-xs bg-secondary-200 text-inherit dark:bg-secondary-700">
        {text.slice(at, at + query.length)}
      </mark>
    );
    from = at + query.length;
    at = lower.indexOf(query, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

function Transcript({
  speechId,
  videoRef,
  onSeek,
}: {
  speechId: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onSeek: (seconds: number) => void;
}) {
  const { data, isLoading, isError } = useSpeechDetail(speechId);
  const headingId = useId();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const words: SubtitleWord[] | null = data?.words ?? null;
  const paragraphs = useMemo(() => transcriptParagraphs(words ?? []), [words]);
  const q = query.trim().toLowerCase();
  const hits = useMemo(
    () => (q ? paragraphs.flat().filter((s) => s.text.toLowerCase().includes(q)).length : 0),
    [paragraphs, q]
  );
  const hitsLabel = q ? (hits === 1 ? '1 Satz gefunden' : `${hits} Sätze gefunden`) : '';
  useAnnouncement(hitsLabel);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || paragraphs.length === 0) return;
    const onTime = () => setActive(sentenceAt(paragraphs, video.currentTime));
    video.addEventListener('timeupdate', onTime);
    return () => video.removeEventListener('timeupdate', onTime);
  }, [videoRef, paragraphs]);

  useEffect(() => {
    if (active < 0 || videoRef.current?.paused !== false) return;
    listRef.current
      ?.querySelector(`[data-sentence="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, videoRef]);

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-h-0 flex-col gap-sm p-md md:overflow-y-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h3 id={headingId} className="m-0 text-sm font-semibold text-foreground">
          Transkript
        </h3>
        {paragraphs.length > 0 ? (
          <div className="relative min-w-0 flex-[0_1_15rem]">
            <label htmlFor={searchId} className="sr-only">
              Im Transkript suchen
            </label>
            <HiMagnifyingGlass
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-foreground-muted"
            />
            <input
              id={searchId}
              type="search"
              placeholder="Im Transkript suchen"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 w-full min-w-0 rounded-sm border-0 bg-input-bg pr-sm pl-8 text-sm text-input-text outline-none placeholder:text-foreground-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
        ) : null}
      </div>
      {hitsLabel ? <p className="m-0 text-xs text-foreground-muted">{hitsLabel}</p> : null}
      {isLoading ? (
        <p className="m-0 text-sm text-foreground-muted">Lädt …</p>
      ) : isError || !data ? (
        <p className="m-0 text-sm text-foreground-muted">
          Das Transkript konnte nicht geladen werden.
        </p>
      ) : paragraphs.length === 0 ? (
        <p className="m-0 max-w-[60ch] text-sm leading-relaxed whitespace-pre-line text-foreground">
          {data.transcript}
        </p>
      ) : (
        <div ref={listRef} className="flex max-w-[62ch] flex-col gap-sm">
          {paragraphs.map((paragraph) => (
            <div key={paragraph[0]!.index} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2">
              <button
                type="button"
                onClick={() => onSeek(paragraph[0]!.start)}
                aria-label={`Ab ${formatSpeechDuration(paragraph[0]!.start)} abspielen`}
                className="h-fit cursor-pointer rounded-xs border-0 bg-transparent p-0 pt-0.5 text-left text-xs text-foreground-muted tabular-nums outline-none hover:text-primary-700 focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:text-primary-300"
              >
                {formatSpeechDuration(paragraph[0]!.start)}
              </button>
              {/* Sätze sind Spans, weil ein <button> nie inline umbricht (Chrome macht
                  daraus inline-block). Klick springt per Delegation; per Tastatur
                  springt man über die Zeitmarke links. */}
              {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
              <p
                className="m-0 text-sm leading-relaxed text-foreground"
                onClick={(e) => {
                  const start = (e.target as HTMLElement).closest<HTMLElement>('[data-start]')
                    ?.dataset.start;
                  if (start) onSeek(Number(start));
                }}
              >
                {paragraph.map((sentence) => (
                  <span
                    key={sentence.index}
                    data-sentence={sentence.index}
                    data-start={sentence.start}
                    className={
                      sentence.index === active
                        ? 'cursor-pointer rounded-xs bg-primary-100 dark:bg-primary-900'
                        : 'cursor-pointer rounded-xs hover:bg-grey-100 dark:hover:bg-grey-800'
                    }
                  >
                    {highlight(sentence.text, q)}{' '}
                  </span>
                ))}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
