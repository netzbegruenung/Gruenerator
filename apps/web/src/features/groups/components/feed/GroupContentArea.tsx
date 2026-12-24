import {
  austauschItems,
  filterGroupFeed,
  type GroupFeedItem,
  type GroupMember,
  type ProjectPageView,
} from '@gruenerator/shared/groups';
import { Button, LoadingSection } from '@gruenerator/ui';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PiMagnifyingGlass, PiPlus, PiX } from 'react-icons/pi';
import { useSearchParams } from 'react-router-dom';

import { type PickerItem } from '../AddExistingPicker';
import { type ShareActions } from '../shareActions';

import { GroupComposer } from './GroupComposer';
import { GroupFeedRow } from './GroupFeedRow';
import { GroupMentionProvider } from './GroupMentions';

interface GroupContentAreaProps {
  groupId: string;
  groupName: string;
  items: GroupFeedItem[];
  isLoading: boolean;
  isAdmin: boolean;
  /** Austausch (Beiträge, Kommentare) only once somebody else is in the Projekt, or in the system Projekt. */
  hasAustausch: boolean;
  /** Offene Ansicht; „austausch" rendert diese Komponente selbst. */
  view: ProjectPageView;
  /**
   * Inhalt der übrigen Ansichten (Übersicht, Workplace, Aufgaben) in voller
   * Breite. `onDiscuss` holt ein Wissen-Element in den Austausch (null: es gibt
   * keinen Austausch).
   */
  pane: (ctx: { onDiscuss: ((item: GroupFeedItem) => void) | null }) => ReactNode;
  /** Öffnet den Austausch an einem Beitrag oder besprochenen Element (`?beitrag=`). */
  onOpenAustausch: (shareId: string) => void;
  isSystem: boolean;
  currentUserId: string | null;
  currentUserName: string | null;
  members: GroupMember[];
  /**
   * „Aus meinen Inhalten" im Composer: öffnet die Auswahl, `onPicked` bekommt, was
   * angehängt werden soll. null: the viewer may not share here (system group, non-admin).
   */
  onPickExisting: ((onPicked: (items: PickerItem[]) => void) => void) | null;
  /** Austausch eingeschaltet (Projekteinstellung)? Aus: Bisheriges bleibt lesbar, Neues geht nicht. */
  austauschEnabled: boolean;
  /** Archivierte Projekte nehmen keine Kommentare mehr an. */
  isArchived: boolean;
  /** Dürfen geteilte Dokumente aus dem Composer von allen bearbeitet werden (Startwert der Projekteinstellung)? */
  writeDocuments: boolean;
  /** Rolle ändern und entfernen; null: der Viewer verwaltet hier nichts. */
  actions: ShareActions | null;
  onUseTemplate: (id: string) => void;
  cloningId: string | null;
  /**
   * „Im Austausch suchen" (Projektmenü) oder „Neuer Beitrag" (Widget): öffnet das
   * Suchfeld bzw. das Beitragsfeld. Jeder Klick ist ein neues Objekt.
   */
  request?: { kind: 'search' | 'write' } | null;
}

export function GroupContentArea({
  groupId,
  groupName,
  items,
  isLoading,
  isAdmin,
  hasAustausch,
  view,
  pane,
  onOpenAustausch,
  isSystem,
  currentUserId,
  currentUserName,
  members,
  onPickExisting,
  austauschEnabled,
  isArchived,
  writeDocuments,
  actions,
  onUseTemplate,
  cloningId,
  request = null,
}: GroupContentAreaProps) {
  const [searchParams] = useSearchParams();
  const focusShareId = searchParams.get('beitrag');
  // Wissen-Elemente, die jemand aus der Liste in den Austausch geholt hat.
  const [discussed, setDiscussed] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  // Das Suchfeld steht nur da, wenn jemand suchen will (Projektmenü), nicht immer.
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Neuer Beitrag über das „+“ im Abschnittskopf, nicht als stehendes Feld.
  const [composerOpen, setComposerOpen] = useState(false);
  useEffect(() => {
    if (request?.kind === 'search') setSearchOpen(true);
    if (request?.kind === 'write') setComposerOpen(true);
  }, [request]);
  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen, request]);
  const closeSearch = () => {
    setQuery('');
    setSearchOpen(false);
  };

  const mentionOptions = useMemo(
    () => ({
      candidates: members
        .filter((m) => m.user_id !== currentUserId)
        .map((m) => ({ userId: m.user_id, label: m.display_name || m.first_name || '' }))
        .filter((c) => c.label),
      // In der System-Gruppe erreicht @alle alle Nutzer*innen: nur wer dort schreiben darf.
      allowAll: !isSystem || !!onPickExisting,
      memberCount: isSystem ? null : members.length,
    }),
    [members, currentUserId, isSystem, onPickExisting]
  );

  // Was in den Austausch gehört, entscheidet `austauschItems`; alles andere
  // ist Wissen und steht in der Liste der Übersicht.
  const austausch = useMemo(
    () => austauschItems(items, discussed, focusShareId),
    [items, discussed, focusShareId]
  );
  const visible = filterGroupFeed(austausch, query);
  const hasQuery = query.trim().length > 0;

  // Aus einer Benachrichtigung (`?beitrag=<shareId>`) oder „Im Austausch besprechen": hinscrollen.
  useEffect(() => {
    if (view !== 'austausch' || !focusShareId || isLoading) return;
    document.getElementById(`beitrag-${focusShareId}`)?.scrollIntoView({ block: 'start' });
  }, [view, focusShareId, isLoading]);

  const onDiscuss = hasAustausch
    ? (item: GroupFeedItem) => {
        const shareId = item.share?.shareId;
        if (!shareId) return;
        setDiscussed((prev) => new Set(prev).add(shareId));
        setQuery('');
        onOpenAustausch(shareId);
      }
    : null;

  const empty = hasQuery ? (
    <div className="flex flex-col items-center gap-1.5 py-2xl text-center">
      <h2 className="m-0 text-xl font-semibold">Nichts gefunden</h2>
      <p className="m-0 text-[15px] text-muted-foreground">
        Kein Beitrag passt zu „{query.trim()}“.
      </p>
    </div>
  ) : (
    <p className="m-0 py-xl text-center text-[15px] text-muted-foreground">
      {onPickExisting
        ? 'Noch nichts im Austausch. Schreib etwas an das Projekt oder teile einen Inhalt mit einer Notiz.'
        : 'Noch keine Beiträge.'}
    </p>
  );

  const austauschSection = (
    <section
      aria-labelledby="projekt-austausch-titel"
      className="mx-auto flex w-full max-w-[800px] flex-col gap-md px-4 pt-2 pb-12 md:pt-6 md:pb-16"
    >
      <div className="flex items-center gap-sm">
        <h2
          id="projekt-austausch-titel"
          className="m-0 min-w-0 flex-1 text-2xl font-semibold max-md:sr-only"
        >
          Austausch
        </h2>
        {onPickExisting && (
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label={composerOpen ? 'Neuen Beitrag schließen' : 'Neuer Beitrag'}
            title={composerOpen ? 'Schließen' : 'Neuer Beitrag'}
            aria-expanded={composerOpen}
            onClick={() => setComposerOpen((v) => !v)}
          >
            {composerOpen ? (
              <PiX aria-hidden className="size-[18px]" />
            ) : (
              <PiPlus aria-hidden className="size-[18px]" />
            )}
          </Button>
        )}
      </div>
      {!austauschEnabled && (
        <p className="m-0 text-[15px] text-muted-foreground">
          Der Austausch ist in diesem Projekt ausgeschaltet. Bisheriges bleibt lesbar.
        </p>
      )}
      {(searchOpen || hasQuery) && (
        <div className="flex h-[38px] w-full items-center gap-xs rounded-full border border-grey-200 bg-card pl-3.5 pr-1 text-muted-foreground focus-within:border-primary-500 dark:border-grey-700">
          <PiMagnifyingGlass aria-hidden className="size-4 shrink-0" />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Im Austausch suchen"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeSearch();
            }}
            placeholder="Im Austausch suchen"
            className="min-w-0 flex-1 border-none bg-transparent text-sm text-foreground outline-none"
          />
          <button
            type="button"
            onClick={closeSearch}
            aria-label="Suche schließen"
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <PiX aria-hidden className="size-4" />
          </button>
        </div>
      )}
      {composerOpen && !hasQuery && onPickExisting && (
        <GroupComposer
          groupId={groupId}
          groupName={groupName}
          memberCount={isSystem ? null : members.length}
          currentUserName={currentUserName}
          onPickExisting={onPickExisting}
          writeDocuments={writeDocuments}
        />
      )}
      {visible.length === 0 ? (
        empty
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {visible.map((item) => (
            <GroupFeedRow
              key={item.key}
              item={item}
              groupId={groupId}
              isAdmin={isAdmin}
              canComment
              commentsLocked={!austauschEnabled || isArchived}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              // Ausgeklappt ist der Normalfall: man soll die Beiträge lesen, ohne zu klicken.
              defaultOpen
              onUseTemplate={onUseTemplate}
              isCloning={cloningId === item.id}
              actions={actions}
            />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <GroupMentionProvider value={mentionOptions}>
      {isLoading ? (
        <LoadingSection label="Inhalte werden geladen …" />
      ) : view === 'austausch' && hasAustausch ? (
        austauschSection
      ) : (
        pane({ onDiscuss })
      )}
    </GroupMentionProvider>
  );
}
