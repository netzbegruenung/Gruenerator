import { type Meeting } from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import {
  Button,
  ConfirmDialogProvider,
  toast,
  useAnnouncement,
  useConfirm,
  WidgetNote,
  WidgetPlacementContext,
} from '@gruenerator/ui';
import { lazy, Suspense, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { PiChatCircle } from 'react-icons/pi';
import { Link, useNavigate, useParams } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';

import { DecisionsCard } from './components/DecisionsCard';
import { MeetingHeader } from './components/MeetingHeader';
import { RenameDialog } from './components/RenameDialog';
import { SearchResults } from './components/SearchResults';
import { ShareDialog } from './components/ShareDialog';
import { SummaryCard } from './components/SummaryCard';
import { TasksCard } from './components/TasksCard';
import { TranscriptCard } from './components/TranscriptCard';
import { searchMeeting } from './meetingSearch';
import { messageOf, useMeeting, useRemoveMeeting } from './useMeetings';

const MeetingChat = lazy(() => import('./components/MeetingChat'));

const PAGE = 'page-surface min-h-dvh bg-background';

function ReadyMeeting({ meeting }: { meeting: Meeting }) {
  useDocumentTitle(meeting.title);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const remove = useRemoveMeeting();
  const [term, setTerm] = useState('');
  const [target, setTarget] = useState<{ segment: number } | null>(null);
  const [dialog, setDialog] = useState<'share' | 'rename' | null>(null);
  const [chat, setChat] = useState<'unused' | 'open' | 'closed'>('unused');
  const chatButtonRef = useRef<HTMLButtonElement>(null);
  const closeChat = useCallback(() => {
    setChat('closed');
    chatButtonRef.current?.focus();
  }, []);

  const isSearching = term.trim() !== '';
  const hits = useMemo(() => searchMeeting(meeting, term), [meeting, term]);
  const resultTitle = hits.length === 0 ? 'Nichts gefunden' : `${hits.length} Treffer`;
  useAnnouncement(isSearching ? resultTitle : '');

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Meeting löschen?',
      description: `„${meeting.title}“ kommt in den Papierkorb. Auch alle, mit denen du es geteilt hast, sehen es dann nicht mehr.`,
    });
    if (!confirmed) return;
    remove.mutate(meeting, {
      onSuccess: () => void navigate('/meetings'),
      onError: (error) => toast.error(messageOf(error)),
    });
  };

  return (
    <div className={`${PAGE} relative flex flex-col`}>
      <div className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-28 md:px-6">
        <MeetingHeader
          meeting={meeting}
          term={term}
          onTerm={setTerm}
          onRename={() => setDialog('rename')}
          onShare={() => setDialog('share')}
          onDelete={() => void handleDelete()}
        />
        {isSearching ? (
          <SearchResults
            title={resultTitle}
            hits={hits}
            onSegment={(segment) => {
              setTerm('');
              setTarget({ segment });
            }}
          />
        ) : (
          <WidgetPlacementContext value="side">
            <div className="grid items-start gap-3 md:gap-4 lg:grid-cols-[2fr_1fr] lg:grid-rows-[auto_1fr] *:min-w-0">
              <div>
                <SummaryCard meeting={meeting} />
              </div>
              <div className="flex flex-col gap-3 md:gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <TasksCard meeting={meeting} />
                <DecisionsCard meeting={meeting} />
              </div>
              <div>
                <TranscriptCard transcript={meeting.transcript} target={target} />
              </div>
            </div>
          </WidgetPlacementContext>
        )}
      </div>

      <div className="sticky bottom-0 z-30 h-0">
        <button
          ref={chatButtonRef}
          type="button"
          aria-expanded={chat === 'open'}
          onClick={() => setChat(chat === 'open' ? 'closed' : 'open')}
          className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-5 inline-flex h-12 cursor-pointer items-center gap-2 rounded-full border border-solid border-black/8 bg-background px-5 font-[inherit] text-base font-bold text-foreground shadow-lg hover:bg-hover-alt dark:border-white/10 dark:bg-grey-800"
        >
          <PiChatCircle aria-hidden className="size-5" />
          Chat
        </button>
        {chat !== 'unused' && (
          <Suspense fallback={null}>
            <MeetingChat meeting={meeting} isOpen={chat === 'open'} onClose={closeChat} />
          </Suspense>
        )}
      </div>

      {dialog === 'share' && <ShareDialog meetingId={meeting.id} onClose={() => setDialog(null)} />}
      {dialog === 'rename' && <RenameDialog meeting={meeting} onClose={() => setDialog(null)} />}
    </div>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className={`${PAGE} grid place-content-center justify-items-center gap-4 p-6 text-center`}>
      {children}
    </div>
  );
}

function MeetingPage() {
  const { slug = '' } = useParams();
  const { data: meeting, error, refetch } = useMeeting(extractSlugSuffix(slug) ?? slug);
  const status = error instanceof ApiError ? error.status : null;
  const toList = (
    <Link to="/meetings" className="font-bold text-primary-700 underline dark:text-primary-200">
      Zu allen Meetings
    </Link>
  );

  // Also with a meeting on screen: it was deleted or is no longer shared.
  if (status === 404 || status === 409) {
    return (
      <Message>
        <h1 className="m-0 text-2xl">Meeting</h1>
        <p className="m-0">{messageOf(error)}</p>
        {toList}
      </Message>
    );
  }
  if (meeting) return <ReadyMeeting key={meeting.id} meeting={meeting} />;
  if (error) {
    return (
      <Message>
        <div role="alert" className="contents">
          <p className="m-0">{messageOf(error)}</p>
          <Button onClick={() => void refetch()}>Nochmal versuchen</Button>
        </div>
        {toList}
      </Message>
    );
  }
  return (
    <Message>
      <WidgetNote>Meeting wird geladen …</WidgetNote>
    </Message>
  );
}

function MeetingRoute() {
  return (
    <ConfirmDialogProvider>
      <MeetingPage />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(MeetingRoute, { title: 'Meeting' });
