import { useMobileKeyboardOffset } from '@gruenerator/shared/hooks';
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  Switch,
  useIsMobile,
} from '@gruenerator/ui';
import { useId, useRef, useState } from 'react';
import { PiCaretDown, PiChatCircle } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import ChatInner from '../../workplace/components/ChatInner';

import { ChatAccessBadge, chatHref, formatRelativeDate, useProjectChats } from './projectChats';

import './projectChatBar.css';

/** Gemeinsamer Look der beiden Bedienelemente unter dem Composer (Teilen-Schalter, „Zuletzt"). */
const PROJECT_CHAT_ROW_CONTROL =
  'inline-flex h-8 items-center gap-xs rounded-full border-none bg-transparent px-3 font-[inherit] text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

interface ProjectChatComposerProps {
  groupId: string;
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
 *
 * Auf dem Handy liegt er als eine Zeile fest am unteren Rand; Schalter und
 * Modellwahl erscheinen, sobald man hineintippt.
 */
export function ProjectChatComposer({
  groupId,
  sharedDefault = true,
  canShare = true,
}: ProjectChatComposerProps) {
  const isMobile = useIsMobile();
  const [sharedChoice, setShared] = useState(sharedDefault);
  const shared = canShare && sharedChoice;
  const hintId = useId();
  const switchId = useId();
  // Kein `:focus-within`: iOS gibt Knöpfen beim Antippen keinen Fokus, die Zeile
  // verschwände also unter dem Finger. Zu geht sie über den Schleier oder Escape.
  const [active, setActive] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  useMobileKeyboardOffset(barRef);

  const shareSwitch = (
    <div className="flex flex-col items-start">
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

  if (isMobile) {
    return (
      <>
        {active && (
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => setActive(false)}
            className="fixed inset-0 z-20 cursor-default border-none bg-background/70"
          />
        )}
        {/* Der Bereich ist selbst nicht bedienbar, er fängt nur Fokus und Escape seiner Felder ab. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <section
          ref={barRef}
          aria-label="Neuen Chat im Projekt starten"
          data-tour="project-composer"
          data-active={active}
          onFocus={() => setActive(true)}
          onKeyDown={(e) => e.key === 'Escape' && setActive(false)}
          className={cn(
            'project-chat-bar fixed inset-x-0 bottom-[var(--mobile-keyboard-offset,0px)] z-20 px-4 pt-5 pb-[max(0.875rem,env(safe-area-inset-bottom))]',
            // Ruhend läuft die Seite weich darunter aus; beim Tippen deckend.
            active ? 'bg-background' : 'bg-linear-to-t from-background from-75% to-transparent'
          )}
        >
          <ChatInner projectId={groupId} teamShared={shared} />
          {active && shareSwitch}
        </section>
      </>
    );
  }

  return (
    <section
      ref={barRef}
      aria-label="Neuen Chat im Projekt starten"
      data-tour="project-composer"
      className="mx-auto w-full max-w-[816px] px-6 pt-6"
    >
      <ChatInner projectId={groupId} teamShared={shared} />
      <div className="flex flex-wrap items-start justify-between gap-sm px-2 pt-2">
        {shareSwitch}
        <RecentChatsMenu groupId={groupId} />
      </div>
    </section>
  );
}

/**
 * „Zuletzt": die Chats des Projekts als Menü unter dem Composer, neueste zuerst.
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
