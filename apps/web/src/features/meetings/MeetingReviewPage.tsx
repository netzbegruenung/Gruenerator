import { MEETING_TITLE_MAX, type Meeting } from '@gruenerator/contracts';
import { FloatingPill } from '@gruenerator/shared/components/EditorChrome';
import { cn, useAnnouncement } from '@gruenerator/ui';
import { useCallback, useState } from 'react';
import { PiArrowLeft } from 'react-icons/pi';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { hasNativeEditorBar, useNativeEditorBar } from '../../hooks/useNativeEditorBar';
import { isEmbedded } from '../../utils/platform';

import { primaryButton } from './components/buttons';
import { ErrorText } from './components/ErrorText';
import { InlineText } from './components/InlineText';
import { LoadedMeeting } from './components/LoadedMeeting';
import { type Entry, ReviewEntries } from './components/ReviewEntries';
import { VoiceButton } from './components/VoiceButton';
import { formatDay, formatDuration } from './formatMeeting';
import { meetingPath } from './paths';
import { messageOf } from './useMeetings';
import { useReview } from './useReview';

/** The one place that is open. */
type Place = { kind: 'voice' | 'decision' | 'task'; id: string } | null;

/** The app's bar has the way out; the name stands in the page, where it can be changed. */
const REVIEW_BAR = { title: 'Auswertung prüfen', canEdit: false, onRename: () => {} };

function Review({ initial }: { initial: Meeting }) {
  const navigate = useNavigate();
  const { meeting, change, problem, flush, accept } = useReview(initial);
  // The app closes this page at once: it has to wait for what is not saved yet.
  const saveRest = useCallback(async () => {
    await flush();
  }, [flush]);
  // Opened from the meeting, closing leads back to it; opened from a notification, to the app.
  const cameFromMeeting = useLocation().key !== 'default';
  const backToMeeting = useCallback(() => void navigate(-1), [navigate]);
  useHostAwareBack('/meetings', saveRest, cameFromMeeting ? backToMeeting : undefined);
  useNativeEditorBar(REVIEW_BAR);
  const [open, setOpen] = useState<Place>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  useDocumentTitle(meeting.title);
  useAnnouncement(isAccepting ? 'Wird gespeichert …' : '');

  const handleAccept = async () => {
    setIsAccepting(true);
    setRefusal(null);
    try {
      if (await accept()) void navigate(meetingPath(meeting));
    } catch (error) {
      setRefusal(messageOf(error));
    } finally {
      setIsAccepting(false);
    }
  };
  const openIn = (kind: 'decision' | 'task') => (open?.kind === kind ? open.id : null);
  const when = [
    formatDay(meeting.startedAt),
    meeting.durationSeconds !== null && formatDuration(meeting.durationSeconds),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="page-surface min-h-dvh bg-background">
      {!hasNativeEditorBar() && (
        <header className="pointer-events-none sticky top-0 z-20 flex justify-between gap-2 px-4 py-4 *:pointer-events-auto md:px-6 [.desktop-layout_&]:top-[var(--titlebar-height)]">
          <FloatingPill className="h-[52px]! rounded-full! p-1!">
            <Link
              // In the app the list is a native screen under this page.
              to={isEmbedded() ? meetingPath(meeting) : '/meetings'}
              aria-label={isEmbedded() ? 'Zurück zum Meeting' : 'Zurück zu allen Meetings'}
              className="flex h-11 items-center gap-2 rounded-full px-4 text-base text-foreground no-underline hover:bg-hover-alt"
            >
              <PiArrowLeft aria-hidden className="size-5" />
              {isEmbedded() ? 'Meeting' : 'Meetings'}
            </Link>
          </FloatingPill>
        </header>
      )}

      <div className="mx-auto w-full max-w-[752px] px-4 pt-4 pb-32">
        <p className="m-0 text-muted-foreground">{when}</p>
        <h1 className="m-0 mt-1 text-[40px] leading-tight font-bold max-md:text-[30px]">
          <InlineText
            label="Titel"
            isOneLine
            maxLength={MEETING_TITLE_MAX}
            value={meeting.title}
            onFocus={() => setOpen(null)}
            onChange={(text) => change({ kind: 'title', text })}
          />
        </h1>
        {meeting.voices.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span>Mit</span>
            {meeting.voices.map((voice) => (
              <VoiceButton
                key={voice.id}
                meeting={meeting}
                voice={voice}
                isOpen={open?.kind === 'voice' && open.id === voice.id}
                onOpenChange={(isOpen) =>
                  setOpen((last) => {
                    if (isOpen) return { kind: 'voice', id: voice.id };
                    return last?.kind === 'voice' && last.id === voice.id ? null : last;
                  })
                }
                onChange={change}
              />
            ))}
          </div>
        )}
        <InlineText
          label="Zusammenfassung"
          maxLength={10_000}
          value={meeting.analysis.summary}
          onFocus={() => setOpen(null)}
          onChange={(text) => change({ kind: 'summary', text })}
          className="mt-6 text-lg leading-relaxed"
        />
        <ReviewEntries
          title="Beschlüsse"
          label="Beschluss"
          kind="decision"
          meeting={meeting}
          openId={openIn('decision')}
          onOpen={(id) => setOpen(id ? { kind: 'decision', id } : null)}
          onChange={({ id, text }: Entry) => change({ kind: 'decision', id, text })}
        />
        <ReviewEntries
          title="Aufgaben"
          label="Aufgabe"
          kind="task"
          meeting={meeting}
          openId={openIn('task')}
          onOpen={(id) => setOpen(id ? { kind: 'task', id } : null)}
          onChange={(entry: Entry) => {
            if (!('unsure' in entry)) return;
            const { id, text, voice, person, unsure } = entry;
            change({ kind: 'task', id, text, voice, person: voice ? null : person, unsure });
          }}
        />
        {(problem || refusal) && (
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <ErrorText>{problem ? `Nicht gespeichert. ${problem}` : (refusal ?? '')}</ErrorText>
            {problem && (
              <button
                type="button"
                onClick={() => void flush()}
                className="min-h-11 cursor-pointer border-none bg-transparent p-0 font-[inherit] text-base font-bold text-primary-700 underline dark:text-primary-200"
              >
                Nochmal speichern
              </button>
            )}
          </div>
        )}
      </div>

      {/* After the text, so the keyboard comes here last; on wide screens it floats at the top. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-0 border-t border-solid border-grey-200 bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:inset-x-auto md:top-4 md:right-6 md:bottom-auto md:border-none md:bg-transparent md:p-0 dark:border-grey-700 md:[.desktop-layout_&]:top-[calc(var(--titlebar-height)+1rem)]">
        <button
          type="button"
          disabled={isAccepting}
          onClick={() => void handleAccept()}
          className={cn(primaryButton, 'w-full shadow-lg md:h-[52px] md:w-auto')}
        >
          Übernehmen
        </button>
      </div>
    </div>
  );
}

function ReviewRoute() {
  return (
    <LoadedMeeting>
      {(meeting) =>
        meeting.isOwner ? (
          <Review key={meeting.id} initial={meeting} />
        ) : (
          <Navigate to={meetingPath(meeting)} replace />
        )
      }
    </LoadedMeeting>
  );
}

export default withAuthRequired(ReviewRoute, { title: 'Auswertung prüfen' });
