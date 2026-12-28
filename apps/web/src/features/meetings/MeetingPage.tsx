import { type Meeting } from '@gruenerator/contracts';
import { postToNativeHost } from '@gruenerator/shared/platform';
import {
  ConfirmDialogProvider,
  toast,
  useAnnouncement,
  useConfirm,
  WidgetPlacementContext,
} from '@gruenerator/ui';
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { PiChatCircle } from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { hasNativeSearch } from '../../hooks/useNativeEditorBar';
import { isEmbedded } from '../../utils/platform';

import { DecisionsCard } from './components/DecisionsCard';
import { LoadedMeeting } from './components/LoadedMeeting';
import { MeetingHeader } from './components/MeetingHeader';
import { RenameDialog } from './components/RenameDialog';
import { SearchResults } from './components/SearchResults';
import { ShareDialog } from './components/ShareDialog';
import { SummaryCard } from './components/SummaryCard';
import { TasksCard } from './components/TasksCard';
import { TranscriptCard } from './components/TranscriptCard';
import { UnreviewedHint } from './components/UnreviewedHint';
import { searchMeeting } from './meetingSearch';
import { reviewPath } from './paths';
import { messageOf, useDownloadPdf, useRemoveMeeting } from './useMeetings';

const MeetingChat = lazy(() => import('./components/MeetingChat'));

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

  const pdf = useDownloadPdf(meeting);
  useAnnouncement(pdf.isPending ? 'PDF wird erstellt …' : '');
  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Meeting löschen?',
      description: `„${meeting.title}“ kommt in den Papierkorb. Auch alle, mit denen du es geteilt hast, sehen es dann nicht mehr.`,
    });
    if (!confirmed) return;
    remove.mutate(meeting, {
      // In the app the list is a native screen under this page: close it instead.
      onSuccess: () =>
        isEmbedded() ? postToNativeHost({ type: 'CLOSE' }) : void navigate('/meetings'),
      onError: (error) => toast.error(messageOf(error)),
    });
  };

  return (
    <div className="page-surface relative flex min-h-dvh flex-col bg-background">
      <div className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-28 md:px-6">
        <MeetingHeader
          meeting={meeting}
          term={term}
          onTerm={setTerm}
          onRename={() => setDialog('rename')}
          onShare={() => setDialog('share')}
          onDelete={() => void handleDelete()}
          onReview={() => void navigate(reviewPath(meeting))}
          onPdf={() => {
            if (!pdf.isPending) pdf.mutate();
          }}
          isPdfPending={pdf.isPending}
        />
        <UnreviewedHint meeting={meeting} className="mb-3 md:mb-4" />
        {isSearching ? (
          <SearchResults
            title={resultTitle}
            hits={hits}
            onSegment={(segment) => {
              setTerm('');
              if (hasNativeSearch()) postToNativeHost({ type: 'PAGE_SEARCH_END' });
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
                <TranscriptCard meeting={meeting} target={target} />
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

      {dialog === 'share' && <ShareDialog meeting={meeting} onClose={() => setDialog(null)} />}
      {dialog === 'rename' && <RenameDialog meeting={meeting} onClose={() => setDialog(null)} />}
    </div>
  );
}

function MeetingRoute() {
  return (
    <ConfirmDialogProvider>
      <LoadedMeeting>
        {(meeting) => <ReadyMeeting key={meeting.id} meeting={meeting} />}
      </LoadedMeeting>
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(MeetingRoute, { title: 'Meeting' });
