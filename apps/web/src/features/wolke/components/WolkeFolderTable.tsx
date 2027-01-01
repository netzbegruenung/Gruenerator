import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@gruenerator/ui';
import { type ShareLink } from '@gruenerator/wolke';
import { useId, useRef, useState } from 'react';
import {
  FiChevronDown,
  FiChevronRight,
  FiFolder,
  FiLock,
  FiMoreHorizontal,
  FiUsers,
} from 'react-icons/fi';

import { productText } from '../../../config/product';

import WolkeAccessMenu from './WolkeAccessMenu';
import WolkeFiles from './WolkeFiles';
import { actionsButtonId, projectCount, useWolkeFolder } from './wolkeFolder';
import WolkeRenameInput from './WolkeRenameInput';

import { cn } from '@/utils/cn';

export interface WolkeFolderActions {
  onRenew: (link: ShareLink) => void;
  onPassword: (link: ShareLink) => void;
  onShare: (link: ShareLink) => void;
  onDisconnect: (link: ShareLink) => void;
}

const ICON_BUTTON =
  'grid h-[38px] shrink-0 place-items-center rounded-lg outline-none hover:bg-hover-alt focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 disabled:pointer-events-none pointer-coarse:h-11';
const MENU_ITEM =
  'min-h-[38px] rounded-lg px-2.5 text-[15px] pointer-coarse:min-h-11 sm:min-h-[38px]';
const HEAD = 'px-2 text-sm font-normal text-muted-foreground';

const WolkeFolderRow = ({ link, actions }: { link: ShareLink; actions: WolkeFolderActions }) => {
  const folder = useWolkeFolder(link);
  const { name, problem, projects } = folder;
  const [expanded, setExpanded] = useState(false);
  const [renaming, setRenaming] = useState(false);
  // Das Menü gibt den Fokus sonst an seinen Knopf zurück, und das Namensfeld schließt sofort.
  const renameNext = useRef(false);
  const actionsRef = useRef<HTMLButtonElement>(null);
  const filesId = useId();

  const open = expanded && !problem;
  const Chevron = open ? FiChevronDown : FiChevronRight;
  const sharedLabel = `Mit ${projectCount(projects.length)} geteilt: ${projects.join(', ')}`;

  return (
    <>
      <TableRow className={cn('hover:bg-transparent', open && 'border-b-transparent')}>
        <TableHead scope="row" className="h-auto py-3 pl-0 pr-2 font-normal">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              aria-label={`Dateien in ${name}`}
              aria-expanded={open}
              aria-controls={open ? filesId : undefined}
              disabled={!!problem}
              onClick={() => setExpanded((value) => !value)}
              className={cn(ICON_BUTTON, 'w-7 pointer-coarse:w-11', problem && 'opacity-40')}
            >
              <Chevron aria-hidden className="size-4 text-muted-foreground" />
            </button>
            <FiFolder
              aria-hidden
              className="size-5 shrink-0 text-primary-600 dark:text-primary-400"
            />
            {renaming ? (
              <WolkeRenameInput
                name={name}
                onSave={folder.rename}
                onDone={(viaKeyboard) => {
                  setRenaming(false);
                  if (viaKeyboard) actionsRef.current?.focus();
                }}
              />
            ) : (
              <>
                {/* Zweiter Weg mit der Maus; für Tastatur und Vorlesen gibt es den Pfeil. */}
                <button
                  type="button"
                  tabIndex={-1}
                  title={name}
                  disabled={!!problem}
                  onClick={() => setExpanded((value) => !value)}
                  className="min-w-0 truncate pl-1 text-left text-base text-foreground"
                >
                  {name}
                </button>
                {projects.length > 0 && (
                  <button
                    type="button"
                    aria-label={sharedLabel}
                    title={sharedLabel}
                    onClick={() => actions.onShare(link)}
                    className={cn(
                      ICON_BUTTON,
                      'h-8 grid-flow-col gap-1 px-1.5 text-sm text-muted-foreground'
                    )}
                  >
                    <FiUsers aria-hidden className="size-[15px]" />
                    {projects.length}
                  </button>
                )}
                {link.has_password && (
                  <FiLock
                    role="img"
                    aria-label="Mit Passwort"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                )}
              </>
            )}
          </div>
        </TableHead>
        <TableCell className="py-3">
          {problem ? (
            <div className="flex min-h-[38px] flex-wrap items-center gap-x-2.5 text-[15px]">
              <span className="text-red-700 dark:text-red-300">{problem.label}</span>
              <button
                type="button"
                onClick={() =>
                  problem.fix === 'renew' ? actions.onRenew(link) : actions.onPassword(link)
                }
                className="min-h-[38px] rounded text-primary-600 underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400 pointer-coarse:min-h-11"
              >
                {problem.fix === 'renew' ? 'Erneuern' : 'Eintragen'}
              </button>
            </div>
          ) : (
            <WolkeAccessMenu folder={folder} />
          )}
        </TableCell>
        <TableCell className="py-3">
          <Switch
            className="align-middle"
            aria-label={`KI-Apps dürfen in ${name} mitlesen`}
            checked={folder.mcp}
            disabled={!!problem}
            onCheckedChange={folder.setMcp}
          />
        </TableCell>
        <TableCell className="py-3 pr-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                ref={actionsRef}
                id={actionsButtonId(link.id)}
                type="button"
                aria-label={`Weitere Aktionen für ${name}`}
                className={cn(ICON_BUTTON, 'ml-auto w-[38px] pointer-coarse:w-11')}
              >
                <FiMoreHorizontal aria-hidden className="size-[18px] text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[210px] rounded-xl p-1.5"
              onCloseAutoFocus={(event) => {
                if (!renameNext.current) return;
                renameNext.current = false;
                event.preventDefault();
                setRenaming(true);
              }}
            >
              {link.share_link && (
                <DropdownMenuItem asChild className={MENU_ITEM}>
                  <a
                    href={link.share_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-foreground no-underline"
                  >
                    {productText('In der Wolke öffnen')}
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                className={MENU_ITEM}
                onSelect={() => {
                  renameNext.current = true;
                }}
              >
                Umbenennen
              </DropdownMenuItem>
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => actions.onShare(link)}>
                Mit Projekten teilen
              </DropdownMenuItem>
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => actions.onPassword(link)}>
                Passwort
              </DropdownMenuItem>
              <DropdownMenuItem className={MENU_ITEM} onSelect={() => void folder.check()}>
                Verbindung prüfen
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                className={cn(MENU_ITEM, 'text-red-700! dark:text-red-300!')}
                onSelect={() => actions.onDisconnect(link)}
              >
                Trennen
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className="hover:bg-transparent">
          <TableCell
            colSpan={4}
            id={filesId}
            className="whitespace-normal pb-3.5 pl-[60px] pr-0 pt-0"
          >
            <WolkeFiles linkId={link.id} linkUrl={link.share_link} label={`Dateien in ${name}`} />
          </TableCell>
        </TableRow>
      )}
    </>
  );
};

interface WolkeFolderTableProps {
  links: ShareLink[];
  actions: WolkeFolderActions;
}

/** Verbundene Ordner auf breiten Bildschirmen. */
const WolkeFolderTable = ({ links, actions }: WolkeFolderTableProps) => (
  <div className="flex flex-col gap-3.5">
    <Table className="table-fixed text-[15px]">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className={cn(HEAD, 'w-[45%] pl-0')}>
            Ordner
          </TableHead>
          <TableHead scope="col" className={cn(HEAD, 'w-[31%]')}>
            {productText('Grünerator darf')}
          </TableHead>
          <TableHead scope="col" className={cn(HEAD, 'w-[15%]')}>
            KI-Apps
          </TableHead>
          <TableHead scope="col" className={cn(HEAD, 'w-[9%] pr-0')}>
            <span className="sr-only">Aktionen</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="[&_tr:last-child]:border-b">
        {links.map((link) => (
          <WolkeFolderRow key={link.id} link={link} actions={actions} />
        ))}
      </TableBody>
    </Table>
    <p className="m-0 text-sm text-muted-foreground">
      {productText(
        'KI-Apps: Claude, ChatGPT und andere lesen über deinen Grünerator-Zugang mit. Wo der Grünerator ablegen darf, dürfen sie es auch.'
      )}
    </p>
  </div>
);

export default WolkeFolderTable;
