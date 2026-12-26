import { Sheet, SheetClose, SheetContent, SheetTitle, Switch } from '@gruenerator/ui';
import { type ShareLink } from '@gruenerator/wolke';
import { useId, useRef, useState } from 'react';
import { FiChevronDown, FiChevronRight, FiFolder, FiLock, FiMoreHorizontal } from 'react-icons/fi';

import { productText } from '../../../config/product';

import WolkeFiles from './WolkeFiles';
import {
  ACCESS_HINT,
  ACCESS_LABEL,
  actionsButtonId,
  projectCount,
  useWolkeFolder,
  WRITE_LOCKED_HINT,
  type WolkeFolder,
} from './wolkeFolder';
import { type WolkeFolderActions } from './WolkeFolderTable';

import { cn } from '@/utils/cn';

const ACTION =
  'flex min-h-11 w-full items-center rounded-lg text-left text-[15px] text-foreground no-underline outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500';

function summaryOf({ problem, access, mcp, projects }: WolkeFolder): string {
  if (problem) return problem.label;
  return [
    ACCESS_LABEL[access],
    mcp && 'auch für KI-Apps',
    projects.length > 0 && `in ${projectCount(projects.length)}`,
  ]
    .filter(Boolean)
    .join(', ');
}

const WolkeFolderSheet = ({
  folder,
  actions,
  onClose,
}: {
  folder: WolkeFolder;
  actions: WolkeFolderActions;
  onClose: () => void;
}) => {
  const { link, name, problem } = folder;
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const saveName = () => {
    const input = nameRef.current;
    if (!input) return;
    if (!input.value.trim()) input.value = name;
    folder.rename(input.value);
  };
  /** Erst das Blatt schließen, dann handeln: sonst lägen zwei Fokusfallen übereinander. */
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        ref={contentRef}
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        // Der Fokus ins Namensfeld öffnete auf dem Handy sofort die Tastatur.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById(actionsButtonId(link.id))?.focus();
        }}
        className="max-h-[90dvh] gap-3.5 overflow-y-auto rounded-t-2xl px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-[15px] outline-none"
      >
        <SheetTitle className="sr-only">Einstellungen für {name}</SheetTitle>
        <div className="flex items-center gap-3">
          <input
            ref={nameRef}
            type="text"
            aria-label="Name des Ordners"
            defaultValue={name}
            enterKeyHint="done"
            onBlur={saveName}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.currentTarget.blur();
              }
            }}
            className="h-11 min-w-0 flex-1 rounded border-0 bg-transparent p-0 font-[Raleway] text-xl font-semibold text-foreground-heading outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          />
          <SheetClose className="min-h-11 rounded px-1 font-bold text-primary-600 outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400">
            Fertig
          </SheetClose>
        </div>

        {problem ? (
          <div className="flex items-center justify-between gap-4">
            <span className="text-red-700 dark:text-red-300">{problem.label}</span>
            <button
              type="button"
              onClick={run(() =>
                problem.fix === 'renew' ? actions.onRenew(link) : actions.onPassword(link)
              )}
              className="min-h-11 rounded px-1 text-primary-600 underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400"
            >
              {problem.fix === 'renew' ? 'Erneuern' : 'Eintragen'}
            </button>
          </div>
        ) : (
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="p-0 pb-1.5 text-sm text-muted-foreground">
              {productText('Grünerator darf')}
            </legend>
            {(['read', 'write'] as const).map((access) => {
              const locked = access === 'write' && folder.writeLocked && folder.access !== 'write';
              return (
                <label
                  key={access}
                  htmlFor={`${id}-${access}`}
                  className="flex min-h-11 gap-3 py-2"
                >
                  <input
                    id={`${id}-${access}`}
                    type="radio"
                    name={`${id}-access`}
                    checked={folder.access === access}
                    disabled={locked}
                    aria-describedby={`${id}-${access}-hint`}
                    onChange={() => folder.setAccess(access)}
                    className="mt-px size-5 shrink-0 accent-primary-600 dark:accent-primary-400"
                  />
                  <span className={cn(locked && 'text-muted-foreground')}>
                    {ACCESS_LABEL[access]}
                    <span
                      id={`${id}-${access}-hint`}
                      className="block text-sm text-muted-foreground"
                    >
                      {locked ? WRITE_LOCKED_HINT : ACCESS_HINT[access]}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}

        <label
          htmlFor={`${id}-mcp`}
          className="flex min-h-11 items-center gap-4 border-t border-grey-200 pt-3.5 dark:border-grey-800"
        >
          <span className="flex-1">
            <span className="block">Auch für andere KI-Apps</span>
            <span id={`${id}-mcp-hint`} className="block text-sm text-muted-foreground">
              Claude, ChatGPT und andere lesen mit
              {folder.access === 'write' ? ' und legen hier auch ab' : ''}.
            </span>
          </span>
          <Switch
            id={`${id}-mcp`}
            aria-label="Auch für andere KI-Apps"
            aria-describedby={`${id}-mcp-hint`}
            checked={folder.mcp}
            disabled={!!problem}
            onCheckedChange={folder.setMcp}
          />
        </label>

        <div className="border-t border-grey-200 pt-1.5 dark:border-grey-800">
          {link.share_link && (
            <a href={link.share_link} target="_blank" rel="noopener noreferrer" className={ACTION}>
              {productText('In der Wolke öffnen')}
            </a>
          )}
          <button type="button" className={ACTION} onClick={run(() => actions.onShare(link))}>
            Mit Projekten teilen
          </button>
          <button type="button" className={ACTION} onClick={run(() => actions.onPassword(link))}>
            Passwort
          </button>
          <button type="button" className={ACTION} onClick={run(() => void folder.check())}>
            Verbindung prüfen
          </button>
          <button
            type="button"
            className={cn(ACTION, 'text-red-700 dark:text-red-300')}
            onClick={run(() => actions.onDisconnect(link))}
          >
            Trennen
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
};

const WolkeFolderEntry = ({ link, actions }: { link: ShareLink; actions: WolkeFolderActions }) => {
  const folder = useWolkeFolder(link);
  const { name, problem } = folder;
  const [expanded, setExpanded] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filesId = useId();
  const open = expanded && !problem;
  const Chevron = open ? FiChevronDown : FiChevronRight;

  return (
    <li>
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? filesId : undefined}
          disabled={!!problem}
          onClick={() => setExpanded((value) => !value)}
          className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-3.5 pl-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
        >
          <Chevron
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground group-disabled:opacity-40"
          />
          <FiFolder
            aria-hidden
            className="size-5 shrink-0 text-primary-600 dark:text-primary-400"
          />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-base text-foreground">{name}</span>
              {link.has_password && (
                <FiLock
                  role="img"
                  aria-label="Mit Passwort"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
              )}
            </span>
            <span
              className={cn(
                'block text-sm',
                problem ? 'text-red-700 dark:text-red-300' : 'text-muted-foreground'
              )}
            >
              {summaryOf(folder)}
            </span>
          </span>
        </button>
        <button
          id={actionsButtonId(link.id)}
          type="button"
          aria-label={`Einstellungen für ${name}`}
          aria-haspopup="dialog"
          onClick={() => setSheetOpen(true)}
          className="grid size-12 shrink-0 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
        >
          <FiMoreHorizontal aria-hidden className="size-[18px] text-muted-foreground" />
        </button>
      </div>
      {open && (
        <div id={filesId} className="pb-2.5 pl-[38px] pr-4">
          <WolkeFiles linkId={link.id} linkUrl={link.share_link} label={`Dateien in ${name}`} />
        </div>
      )}
      {sheetOpen && (
        <WolkeFolderSheet folder={folder} actions={actions} onClose={() => setSheetOpen(false)} />
      )}
    </li>
  );
};

interface WolkeFolderListProps {
  links: ShareLink[];
  actions: WolkeFolderActions;
}

/** Verbundene Ordner auf schmalen Bildschirmen: Einstellungen im Blatt von unten. */
const WolkeFolderList = ({ links, actions }: WolkeFolderListProps) => (
  <ul
    aria-label="Verbundene Ordner"
    className="m-0 list-none divide-y divide-grey-200 rounded-xl border border-grey-200 p-0 dark:divide-grey-800 dark:border-grey-800"
  >
    {links.map((link) => (
      <WolkeFolderEntry key={link.id} link={link} actions={actions} />
    ))}
  </ul>
);

export default WolkeFolderList;
