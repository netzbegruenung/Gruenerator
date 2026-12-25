import { type MeetingListItem, type SchedulePollListItem } from '@gruenerator/contracts';
import {
  Button,
  ConfirmDialogProvider,
  EntryList,
  entryListPage,
  useAnnouncement,
  WidgetNote,
} from '@gruenerator/ui';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { ListHeader } from '../../components/common/ListHeader';
import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import { servesPath } from '../../config/product';

import { quietButton } from './components/buttons';
import { MeetingRow } from './components/MeetingRow';
import { PendingRecordings } from './components/PendingRecordings';
import { RecordDialog } from './components/RecordDialog';
import { UploadDialog } from './components/UploadDialog';
import { RECENT_PATH, RECORDINGS_PATH } from './paths';
import { NEW_POLL_PATH, POLLS_PATH } from './termine/paths';
import { PollRow } from './termine/PollRow';
import { usePolls } from './termine/usePolls';
import { messageOf, useMeetings } from './useMeetings';

/** „Zuletzt“ is a look back; everything stands on the other two tabs. */
const RECENT_COUNT = 20;

/** Without recordings the polls are the whole page. */
const HAS_RECORDINGS = servesPath(RECENT_PATH);
const TITLE = HAS_RECORDINGS ? 'Meetings' : 'Terminumfragen';

const TABS = [
  { href: RECENT_PATH, label: 'Zuletzt' },
  { href: RECORDINGS_PATH, label: 'Aufnahmen' },
  { href: POLLS_PATH, label: 'Terminumfragen' },
];

const EMPTY: Record<string, string> = {
  [RECENT_PATH]: 'Noch nichts da. Nimm ein Meeting auf oder frag nach einem Termin.',
  [RECORDINGS_PATH]: 'Noch keine Meetings. Nimm eins auf oder lade eine Aufnahme hoch.',
  [POLLS_PATH]: 'Noch keine Terminumfragen. Schlag ein paar Termine vor und schick den Link herum.',
};

type Entry = { at: number } & (
  { kind: 'meeting'; item: MeetingListItem } | { kind: 'poll'; item: SchedulePollListItem }
);

function MeetingsPage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const current = !HAS_RECORDINGS ? POLLS_PATH : pathname in EMPTY ? pathname : RECENT_PATH;
  const isRecent = current === RECENT_PATH;
  // In the address, so the shortcut and the recording pill can open the dialog.
  const [params, setParams] = useSearchParams();
  const isRecordOpen = HAS_RECORDINGS && params.has('aufnehmen');
  const setRecordOpen = (isOpen: boolean) =>
    setParams(isOpen ? { aufnehmen: '1' } : {}, { replace: true });
  const [upload, setUpload] = useState<{ recordingId: string | null } | null>(null);
  const [search, setSearch] = useState('');

  const hasMeetings = current !== POLLS_PATH;
  const hasPolls = current !== RECORDINGS_PATH;
  const meetings = useMeetings(search, hasMeetings);
  const polls = usePolls(hasPolls);
  const isPending = (hasMeetings && meetings.isPending) || (hasPolls && polls.isPending);
  const failed = [...(hasMeetings ? [meetings] : []), ...(hasPolls ? [polls] : [])].filter(
    (query) => query.isError && !query.data
  );

  const term = search.toLocaleLowerCase('de');
  const found: Entry[] = [
    ...((hasMeetings && meetings.data) || []).map((item) => ({
      kind: 'meeting' as const,
      item,
      at: Date.parse(item.startedAt),
    })),
    ...((hasPolls && polls.data) || [])
      .filter(({ title }) => title.toLocaleLowerCase('de').includes(term))
      .map((item) => ({ kind: 'poll' as const, item, at: Date.parse(item.createdAt) })),
  ];
  if (isRecent) found.sort((a, b) => b.at - a.at);
  const entries = isRecent && !search ? found.slice(0, RECENT_COUNT) : found;
  useAnnouncement(search && !isPending ? `${entries.length} Treffer` : '');

  return (
    <PageContainer bgClassName="bg-background" className={entryListPage}>
      <ListHeader
        title={TITLE}
        tabs={HAS_RECORDINGS ? TABS : []}
        current={current}
        searchLabel={`${TITLE} durchsuchen`}
        searchPlaceholder={hasMeetings ? 'Thema, Person oder Zitat' : 'Titel suchen'}
        onSearch={setSearch}
        actions={[
          ...(HAS_RECORDINGS
            ? [
                { label: 'Aufnehmen', run: () => setRecordOpen(true), opensDialog: true },
                {
                  label: 'Hochladen',
                  run: () => setUpload({ recordingId: null }),
                  opensDialog: true,
                },
              ]
            : []),
          { label: 'Terminumfrage', run: () => void navigate(NEW_POLL_PATH) },
        ]}
      />

      {hasMeetings && <PendingRecordings />}

      {failed.map((query, index) => (
        <div key={index} role="alert" className="mb-4 flex flex-col items-start gap-sm">
          <WidgetNote>{messageOf(query.error)}</WidgetNote>
          <Button
            variant="brand-outline"
            className={quietButton}
            onClick={() => void query.refetch()}
          >
            Nochmal versuchen
          </Button>
        </div>
      ))}
      {isPending ? (
        <WidgetNote>Wird geladen …</WidgetNote>
      ) : entries.length > 0 ? (
        <EntryList>
          {entries.map((entry) =>
            entry.kind === 'meeting' ? (
              <MeetingRow
                key={entry.item.id}
                meeting={entry.item}
                kind={isRecent ? 'Aufnahme' : null}
                onUpload={(recordingId) => setUpload({ recordingId })}
              />
            ) : (
              <PollRow
                key={entry.item.id}
                poll={entry.item}
                kind={isRecent ? 'Terminumfrage' : null}
              />
            )
          )}
        </EntryList>
      ) : (
        failed.length === 0 && (
          <WidgetNote>
            {search ? 'Nichts gefunden. Versuch es mit einem anderen Begriff.' : EMPTY[current]}
          </WidgetNote>
        )
      )}

      {isRecordOpen && <RecordDialog onClose={() => setRecordOpen(false)} />}
      {upload && <UploadDialog {...upload} onClose={() => setUpload(null)} />}
    </PageContainer>
  );
}

function MeetingsRoute() {
  return (
    <ConfirmDialogProvider>
      <MeetingsPage />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(MeetingsRoute, { title: TITLE });
