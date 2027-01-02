import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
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
import { useLocation } from 'react-router-dom';

import { ListHeader } from '../../components/common/ListHeader';
import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import NotFound from '../../components/pages/NotFound';
import { type GatedToolId, useAllowedTools } from '../../config/adminToolsGate';
import { servesPath } from '../../config/product';
import { useAbrechnungen } from '../reisekosten/api';

import { quietButton } from './components/buttons';
import { ExpensesRow } from './components/ExpensesRow';
import { MeetingRow } from './components/MeetingRow';
import { PendingRecordings } from './components/PendingRecordings';
import { CalendarRow, type CalendarRowProps } from './kalender/CalendarRow';
import { limited } from './kalender/limited';
import { calendarKeys, loadCalendar, loadProjectCalendar } from './kalender/loadCalendar';
import { useCalendarProjects } from './kalender/projects';
import {
  CALENDAR_PATH,
  EXPENSES_PATH,
  MY_CALENDAR_PATH,
  projectCalendarPath,
  RECENT_PATH,
  RECORDINGS_PATH,
  TEST_PHASE,
} from './paths';
import { POLLS_PATH } from './termine/paths';
import { PollRow } from './termine/PollRow';
import { usePolls } from './termine/usePolls';
import { messageOf, useMeetings } from './useMeetings';
import { useNewEntry } from './useNewEntry';

/** „Zuletzt“ is a look back; everything stands on the other tabs. */
const RECENT_COUNT = 20;

/** Where only the polls are served, they are the whole page. */
const TITLE = servesPath(RECENT_PATH) ? 'Termine' : SCHEDULE_POLL_COPY.plural;

const TABS = [
  { href: RECENT_PATH, label: 'Zuletzt' },
  { href: CALENDAR_PATH, label: 'Kalender', badge: TEST_PHASE },
  { href: RECORDINGS_PATH, label: 'Aufnahmen', badge: TEST_PHASE },
  { href: POLLS_PATH, label: SCHEDULE_POLL_COPY.plural },
  { href: EXPENSES_PATH, label: 'Reisekosten', badge: TEST_PHASE },
];

/** Which tool shows a tab. Reisekosten are open to whoever gets to this page. */
const TOOL_OF_TAB: Partial<Record<string, GatedToolId>> = {
  [RECENT_PATH]: 'meetings',
  [CALENDAR_PATH]: 'kalender',
  [RECORDINGS_PATH]: 'meetings',
  [POLLS_PATH]: 'terminumfragen',
};

function mayOpenTab(href: string, tools: ReadonlySet<GatedToolId>): boolean {
  if (!servesPath(href)) return false;
  const tool = TOOL_OF_TAB[href];
  return !tool || tools.has(tool);
}

/** The first row of the tab „Kalender“; the projects follow it. */
const MY_CALENDAR: CalendarRowProps = {
  name: 'Mein Kalender',
  href: MY_CALENDAR_PATH,
  badge: null,
  queryKey: calendarKeys.mine,
  load: loadCalendar,
};

// Every row asks for its next appointment; with many projects, a few at a time.
const loadProjectRow = limited(3, loadProjectCalendar);

/** What an empty list says. */
const EMPTY: Record<string, string> = {
  [RECENT_PATH]:
    'Noch nichts da. Nimm ein Meeting auf, frag nach einem Termin oder rechne eine Reise ab.',
  [RECORDINGS_PATH]: 'Noch keine Meetings. Nimm eins auf oder lade eine Aufnahme hoch.',
  [POLLS_PATH]: 'Noch keine Umfragen. Schlag ein paar Termine vor und schick den Link herum.',
  [EXPENSES_PATH]:
    'Noch keine Abrechnungen. Wähl eine Veranstaltung, den Rest füllen wir so weit wie möglich vor.',
};

type Entry = { at: number } & (
  | { kind: 'meeting'; item: MeetingListItem }
  | { kind: 'poll'; item: SchedulePollListItem }
  | { kind: 'claim'; item: Abrechnung }
  | { kind: 'calendar'; item: CalendarRowProps }
);

function MeetingsPage() {
  const { tools } = useAllowedTools();
  const { pathname } = useLocation();
  const isCalendar = pathname === CALENDAR_PATH;
  const current = isCalendar || pathname in EMPTY ? pathname : RECENT_PATH;
  const tabs = TABS.filter(({ href }) => mayOpenTab(href, tools));
  const isRecent = current === RECENT_PATH;
  const { actions, dialogs, upload } = useNewEntry();
  const [search, setSearch] = useState('');

  const hasMeetings = isRecent || current === RECORDINGS_PATH;
  const hasPolls = (isRecent && tools.has('terminumfragen')) || current === POLLS_PATH;
  const hasClaims = isRecent || current === EXPENSES_PATH;
  const meetings = useMeetings(search, hasMeetings);
  const polls = usePolls(hasPolls);
  const claims = useAbrechnungen(hasClaims);
  const projects = useCalendarProjects(isCalendar);
  const calendars: CalendarRowProps[] = isCalendar
    ? [
        MY_CALENDAR,
        ...projects.listed.map((project) => ({
          name: project.name,
          href: projectCalendarPath(project),
          badge: 'Projekt' as const,
          queryKey: calendarKeys.project(project.id),
          load: (from: string, to: string) => loadProjectRow(project.id, from, to),
        })),
      ]
    : [];
  const shown = [
    ...(hasMeetings ? [meetings] : []),
    ...(hasPolls ? [polls] : []),
    ...(hasClaims ? [claims] : []),
  ];
  const isPending = shown.some((query) => query.isPending);
  // „Mein Kalender“ does not wait for the projects, but their failure is named.
  const failed = [...shown, ...(isCalendar ? [projects.query] : [])].filter(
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
    ...((hasClaims && claims.data) || [])
      .filter(({ titel, state }) =>
        `${titel} ${state.reise.ziel}`.toLocaleLowerCase('de').includes(term)
      )
      .map((item) => ({ kind: 'claim' as const, item, at: Date.parse(item.createdAt) })),
    ...calendars
      .filter(({ name }) => name.toLocaleLowerCase('de').includes(term))
      .map((item) => ({ kind: 'calendar' as const, item, at: 0 })),
  ];
  if (isRecent) found.sort((a, b) => b.at - a.at);
  const entries = isRecent && !search ? found.slice(0, RECENT_COUNT) : found;
  useAnnouncement(search && !isPending ? `${entries.length} Treffer` : '');

  return (
    <PageContainer bgClassName="bg-background" className={entryListPage}>
      <ListHeader
        title={TITLE}
        tabs={tabs.length > 1 ? tabs : []}
        current={current}
        searchLabel={`${TITLE} durchsuchen`}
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
                onUpload={upload}
              />
            ) : entry.kind === 'poll' ? (
              <PollRow
                key={entry.item.id}
                poll={entry.item}
                kind={isRecent ? SCHEDULE_POLL_COPY.name : null}
              />
            ) : entry.kind === 'calendar' ? (
              <CalendarRow key={entry.item.href} {...entry.item} />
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

      {dialogs}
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

export default withAuthRequired(MeetingsRoute, { title: TITLE });
