import { ThreadPrimitive } from '@assistant-ui/react';
import { CompactThread, NotebookChatProvider } from '@gruenerator/chat';
import { type Meeting } from '@gruenerator/contracts';
import { useMobileKeyboardOffset } from '@gruenerator/shared/hooks';
import { Button, cn, WidgetNote } from '@gruenerator/ui';
import { useEffect, useId, useRef } from 'react';
import { PiPlant, PiX } from 'react-icons/pi';

import { messageOf, useMeetingChatHistory } from '../useMeetings';

import { quietButton } from './buttons';

const STARTERS = ['Was sind meine Aufgaben?', 'Was wurde beschlossen?'];

function Welcome() {
  return (
    <div className="flex flex-col items-start gap-2 pt-3">
      <p className="m-0 mb-1 text-muted-foreground">Frag nach allem, was besprochen wurde.</p>
      {STARTERS.map((question) => (
        <ThreadPrimitive.Suggestion
          key={question}
          prompt={question}
          send
          className="min-h-11 cursor-pointer rounded-full border border-solid border-grey-300 bg-transparent px-4 text-left font-[inherit] text-base text-foreground hover:bg-hover-alt dark:border-grey-600"
        >
          {question}
        </ThreadPrimitive.Suggestion>
      ))}
    </div>
  );
}

/**
 * The chat about one meeting: a card above its button, on phones a sheet from
 * the bottom. Not modal, and it stays mounted while closed, so an answer that is
 * being written arrives.
 */
export default function MeetingChat({
  meeting,
  isOpen,
  onClose,
}: {
  meeting: Meeting;
  isOpen: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  useMobileKeyboardOffset(panelRef);
  const history = useMeetingChatHistory(meeting.id);

  // A native listener, because the card is not an interactive control itself.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    panel.addEventListener('keydown', onKeyDown);
    return () => panel.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // The history is loaded once per visit; reopening focuses the field again.
  const isReady = !!history.data;
  useEffect(() => {
    if (!isOpen) return;
    const panel = panelRef.current;
    (panel?.querySelector('textarea') ?? panel?.querySelector('button'))?.focus();
  }, [isOpen, isReady]);

  return (
    <section
      ref={panelRef}
      role="dialog"
      aria-labelledby={titleId}
      hidden={!isOpen}
      className={cn(
        'z-30 flex-col overflow-hidden border border-solid border-black/8 bg-background shadow-xl dark:border-white/10 dark:bg-grey-900',
        isOpen ? 'flex' : 'hidden',
        'absolute bottom-[84px] left-5 h-[460px] max-h-[calc(100dvh-180px)] w-[380px] rounded-[20px]',
        'max-md:fixed max-md:inset-x-0 max-md:bottom-[var(--mobile-keyboard-offset,0px)] max-md:h-[620px] max-md:max-h-[calc(85dvh-var(--mobile-keyboard-height,0px))] max-md:w-auto max-md:rounded-b-none',
        // Clear of the home indicator, which the keyboard covers while it is open.
        'max-md:pb-[max(0px,calc(env(safe-area-inset-bottom)-var(--mobile-keyboard-height,0px)))]'
      )}
    >
      <div className="flex shrink-0 items-center justify-between py-2 pr-2 pl-4">
        <h2 id={titleId} className="m-0 text-lg font-semibold">
          Chat zum Meeting
        </h2>
        <button
          type="button"
          aria-label="Chat schließen"
          onClick={onClose}
          className="grid size-11 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 text-foreground hover:bg-hover-alt"
        >
          <PiX aria-hidden className="size-5" />
        </button>
      </div>
      {history.isPending ? (
        <WidgetNote className="px-4">Verlauf wird geladen …</WidgetNote>
      ) : !history.data ? (
        <div className="flex flex-col items-start gap-sm px-4">
          <p className="m-0">Der Verlauf konnte nicht geladen werden. {messageOf(history.error)}</p>
          <Button
            variant="brand-outline"
            className={quietButton}
            onClick={() => void history.refetch()}
          >
            Nochmal versuchen
          </Button>
        </div>
      ) : (
        <NotebookChatProvider
          // The server reads the meeting from the address and earlier turns from its own history.
          collections={[{ id: meeting.id, name: meeting.title }]}
          endpoint={`/api/meetings/${meeting.id}/chat/stream`}
          initialMessages={history.data}
          dictation={false}
        >
          <CompactThread
            welcome={<Welcome />}
            assistantIcon={<PiPlant aria-hidden className="size-4" />}
            composerPlaceholder="Frag den Grünerator …"
            textClassName="text-base"
          />
        </NotebookChatProvider>
      )}
    </section>
  );
}
