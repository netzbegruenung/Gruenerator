import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  Switch,
} from '@gruenerator/ui';
import { useId, useState } from 'react';
import { PiCaretDown, PiChatCircle } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import ChatInner from '../../workplace/components/ChatInner';

import {
  ChatAccessBadge,
  chatHref,
  formatRelativeDate,
  PROJECT_CHAT_ROW_CONTROL,
  SpaceChatsSection,
  useProjectChats,
} from './SpaceChatsSection';

interface ProjectChatComposerProps {
  groupId: string;
  /**
   * Die Liste der bisherigen Chats darunter: eingeklappt (Standard), offen
   * (Reiter „Chats") oder als Menü „Zuletzt" rechts neben dem Teilen-Schalter
   * (Übersicht).
   */
  chatList?: 'collapsed' | 'open' | 'none';
  /** Startwert des Schalters „Im Projekt teilen" (Projekteinstellung). */
  sharedDefault?: boolean;
  /**
   * Darf die Person im Projekt teilen (Einstellung „Wer darf teilen“)? Nein:
   * der Chat bleibt privat, der Schalter ist gesperrt.
   */
  canShare?: boolean;
}

/**
 * „Neuer Chat in <Projekt>": derselbe Composer wie auf der Startseite (Modus,
 * Modell, Werkzeuge, Anhänge auf „Auto"), ohne Projekt-Picker: die Seite ist die
 * Wahl. Der Chat legt den Thread dann MIT `groupId` an (`pendingGroup`),
 * bevor der erste Turn läuft — der liest den Projekt-Kontext zur Laufzeit.
 * Der Schalter „Im Projekt teilen" entscheidet nur, ob der Chat für die anderen
 * Mitglieder sichtbar ist; das Wissen des Projekts nutzt er auch privat.
 */
export function ProjectChatComposer({
  groupId,
  chatList = 'collapsed',
  sharedDefault = true,
  canShare = true,
}: ProjectChatComposerProps) {
  const [sharedChoice, setShared] = useState(sharedDefault);
  const shared = canShare && sharedChoice;
  const hintId = useId();
  const titleId = useId();
  const switchId = useId();

  const shareSwitch = (
    // Allein unter dem Composer steht er links, wo der Blick nach dem Schreiben
    // weitergeht; neben „Bisherige Chats" bleibt er rechts.
    <div className={cn('flex flex-col', chatList === 'none' ? 'items-start' : 'items-end')}>
      <label htmlFor={switchId} className={cn(PROJECT_CHAT_ROW_CONTROL, 'cursor-pointer')}>
        Im Projekt teilen
        <Switch
          id={switchId}
          size="sm"
          checked={shared}
          onCheckedChange={setShared}
          disabled={!canShare}
          aria-describedby={shared ? undefined : hintId}
        />
      </label>
      {shared ? null : (
        <p id={hintId} className="m-0 px-sm text-[13px] text-muted-foreground">
          {canShare
            ? 'Privat – nutzt trotzdem das Wissen des Projekts'
            : 'Teilen ist hier den Admins vorbehalten – nutzt trotzdem das Wissen des Projekts'}
        </p>
      )}
    </div>
  );

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-xs">
      <h2 id={titleId} className="m-0 text-[17px] font-semibold">
        Neuen Chat im Projekt starten
      </h2>
      <ChatInner projectId={groupId} teamShared={shared} />
      {chatList === 'none' ? (
        <div className="-mx-3 flex flex-wrap items-start justify-between gap-sm">
          {shareSwitch}
          <RecentChatsMenu groupId={groupId} />
        </div>
      ) : (
        <SpaceChatsSection
          groupId={groupId}
          defaultOpen={chatList === 'open'}
          aside={shareSwitch}
        />
      )}
    </section>
  );
}

/**
 * „Zuletzt": die Chats des Projekts als Menü unter dem Composer — der Weg zu
 * ihnen, wenn der Reiter „Chats" ausgeblendet ist. Neueste zuerst.
 */
function RecentChatsMenu({ groupId }: { groupId: string }) {
  const { threads, loaded, isPending, refetch } = useProjectChats(groupId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(PROJECT_CHAT_ROW_CONTROL, 'cursor-pointer')}>
          Zuletzt
          <PiCaretDown aria-hidden className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(60vh,420px)] w-80 overflow-y-auto">
        <DropdownMenuLabel>Chats im Projekt</DropdownMenuLabel>
        {isPending ? (
          <p className="m-0 px-2 py-1.5 text-sm text-muted-foreground">Chats werden geladen …</p>
        ) : !loaded ? (
          <DropdownMenuItem onSelect={() => void refetch()}>
            Konnten nicht geladen werden – erneut versuchen
          </DropdownMenuItem>
        ) : threads.length === 0 ? (
          <p className="m-0 px-2 py-1.5 text-sm text-muted-foreground">
            Noch keine Chats. Starte oben den ersten.
          </p>
        ) : (
          threads.map((t) => (
            <DropdownMenuItem key={t.id} asChild>
              <Link to={chatHref(t)} className="flex items-center gap-sm no-underline">
                <PiChatCircle aria-hidden className="size-4 shrink-0 text-grey-500" />
                <span className="min-w-0 flex-1 truncate">{t.title || 'Neue Unterhaltung'}</span>
                <ChatAccessBadge thread={t} />
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatRelativeDate(t.updatedAt)}
                </span>
              </Link>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
