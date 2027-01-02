import { type Meeting } from '@gruenerator/contracts';
import { FloatingPill, PillButton } from '@gruenerator/shared/components/EditorChrome';
import { cn, useIsMobile } from '@gruenerator/ui';
import { PiArrowLeft, PiDotsThree, PiDownloadSimple, PiMagnifyingGlass, PiX } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { ActionMenu, type MenuAction, toBarActions } from '../../../components/common/ActionMenu';
import { hasNativeEditorBar, useNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import { isEmbedded } from '../../../utils/platform';
import { formatDay, formatDuration } from '../formatMeeting';
import { TEST_PHASE } from '../paths';
import { speakerName } from '../people';

const PEOPLE_SHOWN = 4;
const PDF_LABEL = 'Als PDF herunterladen';
const iconButton =
  'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 text-foreground hover:bg-hover-alt';

interface MeetingHeaderProps {
  meeting: Meeting;
  term: string;
  onTerm: (term: string) => void;
  onRename: () => void;
  onShare: () => void;
  onDelete: () => void;
  onReview: () => void;
  onPdf: () => void;
  isPdfPending: boolean;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join('');

/** Not in the app: its bar above this page has the way out. */
function BackLink() {
  if (isEmbedded()) return null;
  return (
    <Link
      to="/meetings"
      aria-label="Zurück zu „Termine“"
      title="Zurück zu „Termine“"
      className={iconButton}
    >
      <PiArrowLeft aria-hidden className="size-[22px]" />
    </Link>
  );
}

function SearchField({ term, onTerm }: Pick<MeetingHeaderProps, 'term' | 'onTerm'>) {
  return (
    <div role="search" className="flex h-full min-w-0 flex-1 items-center gap-2 pl-2">
      <PiMagnifyingGlass aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <input
        type="search"
        aria-label="Im Meeting suchen"
        placeholder="Im Meeting suchen …"
        value={term}
        onChange={(event) => onTerm(event.target.value)}
        className="h-full min-w-0 flex-1 border-none bg-transparent font-[inherit] text-base text-foreground outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {term && (
        <button
          type="button"
          aria-label="Suche leeren"
          onClick={(event) => {
            onTerm('');
            // The button goes; whoever used it wants to type on.
            event.currentTarget.parentElement?.querySelector('input')?.focus();
          }}
          className={cn(iconButton, 'md:size-9')}
        >
          <PiX aria-hidden className="size-5" />
        </button>
      )}
    </div>
  );
}

function People({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  const rest = names.length - PEOPLE_SHOWN;
  const circle =
    'grid size-8 place-items-center rounded-full bg-primary-100 text-xs font-bold text-primary-800 ring-2 ring-background dark:bg-primary-900 dark:text-primary-100';
  return (
    <span
      role="img"
      aria-label={`Teilnehmende: ${names.join(', ')}`}
      title={names.join(', ')}
      className="flex shrink-0 -space-x-2 px-1 max-lg:hidden"
    >
      {names.slice(0, PEOPLE_SHOWN).map((name) => (
        <span key={name} className={circle}>
          {initials(name)}
        </span>
      ))}
      {rest > 0 && <span className={circle}>+{rest}</span>}
    </span>
  );
}

export function MeetingHeader(props: MeetingHeaderProps) {
  const { meeting, term, onTerm, onRename, onShare, onDelete, onReview, onPdf, isPdfPending } =
    props;
  const isMobile = useIsMobile();
  // Once each: the parts of a long recording may have a voice of the same person each.
  const names = [
    ...new Set(
      meeting.voices
        .filter(({ name, isMe }) => name !== null || isMe)
        .map(({ id }) => speakerName(meeting.voices, id))
    ),
  ];
  const when = [
    formatDay(meeting.startedAt),
    meeting.durationSeconds !== null && formatDuration(meeting.durationSeconds),
    TEST_PHASE,
  ]
    .filter(Boolean)
    .join(' · ');
  const pdf: MenuAction = { label: PDF_LABEL, run: onPdf };
  const actions: MenuAction[] = [
    ...(isMobile || hasNativeEditorBar()
      ? [{ label: 'Teilen', run: onShare, opensDialog: true } as const, pdf]
      : []),
    { label: 'Auswertung bearbeiten', run: onReview },
    { label: 'Umbenennen', run: onRename, opensDialog: true },
    { label: 'In Projekt verschieben', run: onShare, opensDialog: true },
    { label: 'Löschen', run: onDelete, opensDialog: true },
  ];

  const isInAppBar = useNativeEditorBar({
    title: meeting.title,
    // Renaming is an entry of the menu, as in the browser.
    canEdit: false,
    onRename: () => {},
    onSearch: onTerm,
    actions: toBarActions(meeting.isOwner ? actions : [pdf]),
  });

  if (isInAppBar) {
    return (
      <header className="pt-3 pb-3">
        <h1 className="sr-only">{meeting.title}</h1>
        <p className="m-0 text-sm text-muted-foreground">{when}</p>
      </header>
    );
  }

  if (isMobile) {
    return (
      <header className="sticky top-0 z-20 -mx-4 bg-background px-4 pb-3">
        <div className={cn('flex h-14 items-center gap-1', isEmbedded() ? '-mr-2.5' : '-mx-2.5')}>
          <BackLink />
          <div className="min-w-0 flex-1">
            <h1 className="m-0 truncate text-lg leading-tight font-semibold">{meeting.title}</h1>
            <p className="m-0 truncate text-sm text-muted-foreground">{when}</p>
          </div>
          {meeting.isOwner ? (
            <ActionMenu actions={actions}>
              <button type="button" aria-label="Mehr" className={iconButton}>
                <PiDotsThree aria-hidden className="size-7" />
              </button>
            </ActionMenu>
          ) : (
            <button
              type="button"
              aria-label={PDF_LABEL}
              aria-busy={isPdfPending}
              onClick={onPdf}
              className={cn(iconButton, 'aria-busy:opacity-50')}
            >
              <PiDownloadSimple aria-hidden className="size-6" />
            </button>
          )}
        </div>
        <div className="h-12 rounded-full border border-solid border-grey-300 pr-1 pl-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary-600 dark:border-grey-600">
          <SearchField term={term} onTerm={onTerm} />
        </div>
      </header>
    );
  }

  return (
    <header className="pointer-events-none sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_minmax(180px,240px)_auto] lg:grid-cols-[minmax(0,1fr)_minmax(200px,320px)_minmax(max-content,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(200px,520px)_minmax(max-content,1fr)] items-center gap-2.5 py-4 *:pointer-events-auto [.desktop-layout_&]:top-[var(--titlebar-height)]">
      <FloatingPill
        className={cn(
          'h-[52px]! max-w-full justify-self-start rounded-full! pr-5!',
          isEmbedded() ? 'pl-5!' : 'pl-1!'
        )}
      >
        <BackLink />
        <div className="min-w-0">
          <h1 className="m-0 truncate font-body text-base leading-tight font-bold tracking-normal text-foreground">
            {meeting.title}
          </h1>
          <p className="m-0 truncate text-sm leading-tight text-muted-foreground">{when}</p>
        </div>
      </FloatingPill>
      <FloatingPill className="h-[52px]! rounded-full! focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary-600">
        <SearchField term={term} onTerm={onTerm} />
      </FloatingPill>
      <FloatingPill className="h-[52px]! gap-1.5! justify-self-end rounded-full!">
        <People names={names} />
        <PillButton
          variant="label"
          className="px-3.5! aria-busy:opacity-50"
          aria-label={PDF_LABEL}
          title={PDF_LABEL}
          aria-busy={isPdfPending}
          onClick={onPdf}
        >
          PDF
        </PillButton>
        {meeting.isOwner && (
          <>
            <PillButton variant="label" className="px-3.5!" onClick={onShare}>
              Teilen
            </PillButton>
            <ActionMenu actions={actions}>
              <PillButton aria-label="Mehr">
                <PiDotsThree aria-hidden />
              </PillButton>
            </ActionMenu>
          </>
        )}
      </FloatingPill>
    </header>
  );
}
