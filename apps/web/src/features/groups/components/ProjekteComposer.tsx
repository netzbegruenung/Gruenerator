import { buildGroupPath } from '@gruenerator/shared/groups';
import { TypingAnimation, useIsMobile } from '@gruenerator/ui';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { FiCornerDownLeft, FiSearch } from 'react-icons/fi';
import { LuFolderCog } from 'react-icons/lu';
import { useNavigate } from 'react-router-dom';

import { type GroupSummary } from '../hooks/useGroups';

interface ProjekteComposerProps {
  /** The user's own projects — the corpus the composer searches across. */
  projekte: GroupSummary[];
  isCreating: boolean;
  onCreate: (name: string) => void;
}

interface Option {
  key: string;
  render: () => React.ReactNode;
  onSelect: () => void;
}

const MAX_MATCHES = 6;

const PLACEHOLDERS = [
  'Projekt anlegen oder suchen …',
  'Neues Projekt erstellen …',
  'Projekt suchen …',
];
const PLACEHOLDERS_SHORT = ['Projekt anlegen …', 'Projekt suchen …'];

function ProjektIcon() {
  return (
    <span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-lg bg-[var(--projekte-icon-bg,#D6EBE8)] text-[var(--projekte-icon,#12504A)] dark:bg-[var(--projekte-icon-bg,#112423)] dark:text-[var(--projekte-icon,#9AD6CF)]">
      <LuFolderCog className="h-[15px] w-[15px]" />
    </span>
  );
}

/**
 * Create-or-search pill for the Projekte landing — same visual shell as the office
 * `DocsComposer`, pared down to two jobs: filter the user's own projects (jump to
 * one) and create a new one (one kind of project, members can join later). No doc kinds, templates, backend search or
 * imports.
 */
export function ProjekteComposer({ projekte, isCreating, onCreate }: ProjekteComposerProps) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    },
    []
  );

  const query = q.trim();
  const lcQuery = query.toLowerCase();
  const matches = lcQuery
    ? projekte.filter((s) => s.name.toLowerCase().includes(lcQuery)).slice(0, MAX_MATCHES)
    : [];
  // No name match → the user is naming a new project, so the create actions lead.
  const promptMode = query.length > 0 && matches.length === 0;

  const runCreate = () => {
    if (!query || isCreating) return;
    onCreate(query);
  };

  const searchOptions: Option[] = matches.map((s) => ({
    key: `projekt-${s.id}`,
    onSelect: () => navigate(buildGroupPath(s)),
    render: () => (
      <div className="flex w-full min-w-0 items-center gap-3">
        <ProjektIcon />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-[var(--projekte-text,#22382E)] dark:text-foreground">
            {s.name}
          </div>
          <div className="text-xs text-muted-brand">Projekt öffnen</div>
        </div>
      </div>
    ),
  }));

  const createOptions: Option[] = query
    ? [
        {
          key: 'create',
          onSelect: runCreate,
          render: () => (
            <div className="flex w-full min-w-0 items-center gap-3">
              <ProjektIcon />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-[var(--projekte-text,#22382E)] dark:text-foreground">
                  {`„${query}" als Projekt erstellen`}
                </div>
                <div className="text-xs text-muted-brand">Allein oder mit anderen</div>
              </div>
              <FiCornerDownLeft size={14} className="flex-none text-muted-brand" />
            </div>
          ),
        },
      ]
    : [];

  const options: Option[] = promptMode
    ? [...createOptions, ...searchOptions]
    : [...searchOptions, ...createOptions];

  // No match means the text is most likely not a name at all (#3498: a chat prompt became a
  // Projekt), so nothing is preselected: creating takes a click or an arrow key first.
  const selected = active === null ? (promptMode ? -1 : 0) : Math.min(active, options.length - 1);
  const selectedOption = options[selected];
  const submit = () => selectedOption?.onSelect();
  const showDropdown = open && query.length > 0 && options.length > 0;

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(Math.min(selected + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(Math.max(selected - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative mx-auto mt-10 w-full max-w-[760px]">
      <div className="flex items-center gap-3 rounded-full border border-[var(--projekte-border,#DFE8E2)] bg-white py-[9px] pl-[22px] pr-[9px] shadow-[0_4px_22px_rgb(var(--projekte-shadow,31_63_51)/.07)] transition-colors focus-within:border-grey-400 max-sm:gap-2 max-sm:pl-4 dark:border-grey-700 dark:bg-grey-800 dark:focus-within:border-grey-500">
        <div className="relative min-w-0 flex-1">
          {query.length === 0 && (
            <TypingAnimation
              words={isMobile ? PLACEHOLDERS_SHORT : PLACEHOLDERS}
              loop
              className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 truncate text-base text-muted-brand"
              typeSpeed={45}
              deleteSpeed={20}
              pauseDelay={1400}
            />
          )}
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(null);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              blurTimer.current = setTimeout(() => setOpen(false), 120);
            }}
            onKeyDown={onKeyDown}
            aria-label="Projekt erstellen oder suchen"
            className="w-full min-w-0 border-0 bg-transparent py-[9px] text-base text-[var(--projekte-text,#22382E)] outline-none placeholder:text-muted-brand dark:text-foreground"
          />
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={submit}
          disabled={!selectedOption || isCreating}
          aria-label="Auswahl bestätigen"
          className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-full bg-[var(--projekte-accent,#4C8A6E)] text-white transition-[background,transform] hover:bg-[var(--projekte-accent-hover,#3E7A5F)] active:scale-95 disabled:opacity-50"
        >
          {isCreating ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.1}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[17px] w-[17px]"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          )}
        </button>
      </div>

      {showDropdown && (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- onMouseDown only preserves focus for the click below; the options themselves are real buttons
        <div
          className="absolute left-0 right-0 top-full z-20 mt-2 max-h-[360px] overflow-y-auto overflow-x-hidden rounded-2xl border border-[var(--projekte-border,#E1E9E4)] bg-white p-1.5 shadow-[0_20px_50px_rgb(var(--projekte-shadow,31_63_51)/.18)] dark:border-grey-700 dark:bg-grey-800"
          onMouseDown={(e) => {
            e.preventDefault();
            if (blurTimer.current) clearTimeout(blurTimer.current);
          }}
        >
          {!promptMode && (
            <div className="flex items-center gap-2 px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-brand">
              <FiSearch size={11} /> Deine Projekte
            </div>
          )}
          {options.map((opt, i) => (
            <button
              key={opt.key}
              type="button"
              onMouseEnter={() => setActive(i)}
              onClick={opt.onSelect}
              className={`flex w-full min-w-0 items-center rounded-xl px-3 py-2.5 text-left transition-colors ${
                i === selected
                  ? 'bg-[var(--projekte-hover,#F2F6F3)] dark:bg-grey-700/60'
                  : 'hover:bg-[var(--projekte-hover,#F2F6F3)] dark:hover:bg-grey-700/60'
              }`}
            >
              {opt.render()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
