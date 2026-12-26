import {
  type Abrechnung,
  type MeetingListItem,
  type SchedulePollListItem,
} from '@gruenerator/contracts';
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

import { type MenuAction } from '../../components/common/ActionMenu';
import { ListHeader } from '../../components/common/ListHeader';
import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import NotFound from '../../components/pages/NotFound';
import { type GatedToolId, useAllowedTools } from '../../config/adminToolsGate';
import { useAbrechnungen } from '../reisekosten/api';

import { quietButton } from './components/buttons';
import { ExpensesRow } from './components/ExpensesRow';
import { MeetingRow } from './components/MeetingRow';
import { PendingRecordings } from './components/PendingRecordings';
import { RecordDialog } from './components/RecordDialog';
import { UploadDialog } from './components/UploadDialog';
import { EXPENSES_PATH, RECENT_PATH, RECORDINGS_PATH } from './paths';
import { NEW_POLL_PATH, POLLS_PATH } from './termine/paths';
import { PollRow } from './termine/PollRow';
import { usePolls } from './termine/usePolls';
import { messageOf, useMeetings } from './useMeetings';

/** „Zuletzt“ is a look back; everything stands on the other tabs. */
const RECENT_COUNT = 20;

const TABS = [
  { href: RECENT_PATH, label: 'Zuletzt' },
  { href: RECORDINGS_PATH, label: 'Aufnahmen' },
  { href: POLLS_PATH, label: 'Grudels' },
  { href: EXPENSES_PATH, label: 'Reisekosten', badge: 'Experimentell' },
];

/** Which tools show a tab. Reisekosten are open to whoever gets to this page. */
function mayOpenTab(href: string, tools: ReadonlySet<GatedToolId>): boolean {
  if (href === EXPENSES_PATH) return true;
  return tools.has(href === POLLS_PATH ? 'terminumfragen' : 'meetings');
}

const EMPTY: Record<string, string> = {
  [RECENT_PATH]:
    'Noch nichts da. Nimm ein Meeting auf, frag nach einem Termin oder rechne eine Reise ab.',
  [RECORDINGS_PATH]: 'Noch keine Meetings. Nimm eins auf oder lade eine Aufnahme hoch.',
  [POLLS_PATH]: 'Noch keine Grudels. Schlag ein paar Termine vor und schick den Link herum.',
  [EXPENSES_PATH]:
    'Noch keine Abrechnungen. Wähl eine Veranstaltung, den Rest füllen wir so weit wie möglich vor.',
};

type Entry = { at: number } & (
  | { kind: 'meeting'; item: MeetingListItem }
  | { kind: 'poll'; item: SchedulePollListItem }
  | { kind: 'claim'; item: Abrechnung }
);

function MeetingsPage() {
  const navigate = useNavigate();
  const { tools } = useAllowedTools();
  const canRecord = tools.has('meetings');
  const canPoll = tools.has('terminumfragen');
  const { pathname } = useLocation();
  const current = pathname in EMPTY ? pathname : RECENT_PATH;
  const isRecent = current === RECENT_PATH;
  // In the address, so the shortcut and the recording pill can open the dialog.
  const [params, setParams] = useSearchParams();
  const isRecordOpen = params.has('aufnehmen');
  const setRecordOpen = (isOpen: boolean) =>
    setParams(isOpen ? { aufnehmen: '1' } : {}, { replace: true });
  const [upload, setUpload] = useState<{ recordingId: string | null } | null>(null);
  const [search, setSearch] = useState('');

  const hasMeetings = isRecent || current === RECORDINGS_PATH;
  const hasPolls = (isRecent && canPoll) || current === POLLS_PATH;
  const hasClaims = isRecent || current === EXPENSES_PATH;
  const meetings = useMeetings(search, hasMeetings);
  const polls = usePolls(hasPolls);
  const claims = useAbrechnungen(hasClaims);
  const shown = [
    ...(hasMeetings ? [meetings] : []),
    ...(hasPolls ? [polls] : []),
    ...(hasClaims ? [claims] : []),
  ];
  const isPending = shown.some((query) => query.isPending);
  const failed = shown.filter((query) => query.isError && !query.data);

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
    ...((hasClaims && claims.data) || [])
      .filter(({ titel, state }) =>
        `${titel} ${state.reise.ziel}`.toLocaleLowerCase('de').includes(term)
      )
      .map((item) => ({ kind: 'claim' as const, item, at: Date.parse(item.createdAt) })),
  ];
  if (isRecent) found.sort((a, b) => b.at - a.at);
  const entries = isRecent && !search ? found.slice(0, RECENT_COUNT) : found;
  useAnnouncement(search && !isPending ? `${entries.length} Treffer` : '');

  const recordActions: MenuAction[] = [
    { label: 'Aufnehmen', run: () => setRecordOpen(true), opensDialog: true },
    { label: 'Hochladen', run: () => setUpload({ recordingId: null }), opensDialog: true },
  ];
  const pollAction: MenuAction = { label: 'Grudel', run: () => void navigate(NEW_POLL_PATH) };
  const actions: MenuAction[] = [
    ...(canRecord ? recordActions : []),
    ...(canPoll ? [pollAction] : []),
    { label: 'Reisekosten', run: () => void navigate('/reisekosten/neu') },
  ];

  return (
    <PageContainer bgClassName="bg-background" className={entryListPage}>
      <ListHeader
        title="Termine"
        tabs={TABS.filter(({ href }) => mayOpenTab(href, tools))}
        current={current}
        searchLabel="Termine durchsuchen"
        searchPlaceholder={hasMeetings ? 'Thema, Person oder Zitat' : 'Titel suchen'}
        onSearch={setSearch}
        actions={actions}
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
            ) : entry.kind === 'poll' ? (
              <PollRow key={entry.item.id} poll={entry.item} kind={isRecent ? 'Grudel' : null} />
            ) : (
              <ExpensesRow
                key={entry.item.id}
                claim={entry.item}
                kind={isRecent ? 'Reisekosten' : null}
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

      {canRecord && isRecordOpen && <RecordDialog onClose={() => setRecordOpen(false)} />}
      {upload && <UploadDialog {...upload} onClose={() => setUpload(null)} />}
    </PageContainer>
  );
}

function MeetingsRoute() {
  const { tools } = useAllowedTools();
  const { pathname } = useLocation();
  if (!mayOpenTab(pathname, tools)) return <NotFound />;
  return (
    <ConfirmDialogProvider>
      <MeetingsPage />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(MeetingsRoute, { title: 'Termine' });
