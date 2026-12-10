import {
  groupFeedKindMeta,
  type GroupFeedItem,
  PROJECT_SEARCH_STATE_LABELS,
  searchSummary,
} from '@gruenerator/shared/groups';
import {
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { type ReactNode, useState } from 'react';
import { PiDotsThree, PiMagnifyingGlass, PiX } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { FEED_KIND_ICONS, feedItemHref } from '../../../config/groupFeedPresentation';
import { hasShareMenu, ShareMenuItems, type ShareActions } from '../../shareActions';

interface ProjectContextDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: GroupFeedItem[];
  actions: ShareActions | null;
  /** „Hinzufügen"-Menü; null, wo die Person nichts hinzufügen darf. */
  addMenu: ReactNode;
}

const day = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }) : '';

/**
 * „Kontext" als Liste im Dialog: was Chats im Projekt nutzen, mit Suche,
 * „Hinzufügen" und je Zeile dem Menü für Rolle und Entfernen.
 */
export function ProjectContextDialog({
  open,
  onOpenChange,
  items,
  actions,
  addMenu,
}: ProjectContextDialogProps) {
  const [query, setQuery] = useState<string | null>(null);
  const q = query?.trim().toLowerCase() ?? '';
  const { searchable, total: searchTotal } = searchSummary(items);
  const shown = q ? items.filter((i) => i.title.toLowerCase().includes(q)) : items;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery(null);
        onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl sm:rounded-[24px]"
      >
        <div className="flex items-center gap-xs px-lg pt-lg pb-sm">
          <DialogTitle className="m-0 min-w-0 flex-1 text-2xl font-semibold">Kontext</DialogTitle>
          <DialogDescription className="sr-only">
            Dateien, Docs und Notebooks, die Chats im Projekt nutzen.
          </DialogDescription>
          {query === null ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Kontext durchsuchen"
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] border-none bg-transparent text-foreground hover:bg-muted"
            >
              <PiMagnifyingGlass aria-hidden className="size-5" />
            </button>
          ) : (
            <input
              type="search"
              // Der Knopf davor ist eben verschwunden: der Fokus muss ins Feld.
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                }
              }}
              aria-label="Kontext durchsuchen"
              placeholder="Suchen"
              className="h-9 w-44 min-w-0 rounded-[10px] border border-grey-200 bg-card px-2.5 text-sm text-foreground dark:border-grey-700"
            />
          )}
          {addMenu}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Schließen"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] border-none bg-transparent text-foreground hover:bg-muted"
          >
            <PiX aria-hidden className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-md">
          {shown.length === 0 ? (
            <p className="m-0 py-xl text-center text-[15px] text-muted-foreground">
              {q ? 'Nichts gefunden.' : 'Noch kein Kontext im Projekt.'}
            </p>
          ) : (
            <table className="w-full border-collapse text-[15px]">
              <thead>
                <tr className="border-b border-grey-200 text-left text-sm text-muted-foreground dark:border-grey-700">
                  <th scope="col" className="px-sm py-2 font-normal">
                    Name
                  </th>
                  <th scope="col" className="px-sm py-2 font-normal max-sm:hidden">
                    Art
                  </th>
                  <th scope="col" className="px-sm py-2 font-normal">
                    Geteilt
                  </th>
                  <th scope="col" className="w-10 p-0">
                    <span className="sr-only">Aktionen</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <ContextRow key={item.key} item={item} actions={actions} />
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="m-0 px-lg pt-sm pb-lg text-sm text-muted-foreground">
          {items.length === 1 ? '1 Eintrag' : `${items.length} Einträge`}
          {searchTotal > 0 && ` · ${searchable} von ${searchTotal} durchsuchbar`}
        </p>
      </DialogContent>
    </Dialog>
  );
}

function ContextRow({ item, actions }: { item: GroupFeedItem; actions: ShareActions | null }) {
  const Icon = FEED_KIND_ICONS[item.kind];
  const href = feedItemHref(item);
  const name = (
    <>
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="truncate">{item.title}</span>
      {item.searchState && item.searchState !== 'ready' && (
        // Nur der Punkt, der Titel braucht die Breite; die Zahl steht unter der Liste.
        <span
          className="flex shrink-0 items-center"
          title={PROJECT_SEARCH_STATE_LABELS[item.searchState]}
        >
          <span
            aria-hidden
            className={`size-2 shrink-0 rounded-full ${
              item.searchState === 'failed' ? 'bg-red-600' : 'bg-amber-500'
            }`}
          />
          <span className="sr-only">{PROJECT_SEARCH_STATE_LABELS[item.searchState]}</span>
        </span>
      )}
    </>
  );
  const nameCls = 'flex min-w-0 items-center gap-2.5 text-foreground no-underline';
  return (
    <tr className="group/row border-b border-grey-100 hover:bg-background-alt dark:border-grey-800">
      <td className="max-w-0 px-sm py-3">
        {href ? (
          <Link to={href} className={cn(nameCls, 'hover:underline')}>
            {name}
          </Link>
        ) : (
          <span className={nameCls}>{name}</span>
        )}
      </td>
      <td className="px-sm py-3 whitespace-nowrap text-muted-foreground max-sm:hidden">
        {groupFeedKindMeta(item.kind).label}
      </td>
      <td className="px-sm py-3 whitespace-nowrap text-muted-foreground">{day(item.sharedAt)}</td>
      <td className="p-0 pr-1 text-right">
        {actions && hasShareMenu(item, actions) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Weitere Aktionen für ${item.title}`}
                className="grid size-8 cursor-pointer place-items-center rounded-md border-none bg-transparent text-foreground hover:bg-muted focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100 data-[state=open]:opacity-100"
              >
                <PiDotsThree aria-hidden className="size-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <ShareMenuItems item={item} actions={actions} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </td>
    </tr>
  );
}
