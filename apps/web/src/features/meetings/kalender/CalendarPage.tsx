import { isoDaySchema, type CalendarView } from '@gruenerator/contracts';
import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
  PillTitle,
} from '@gruenerator/shared/components/EditorChrome';
import { useIsBreakpoint } from '@gruenerator/shared/hooks';
import { Calendar, ConfirmDialogProvider, NewButton, WidgetNote } from '@gruenerator/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { ActionMenu } from '../../../components/common/ActionMenu';
import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import { CALENDAR_PATH } from '../paths';
import { useNewEntry } from '../useNewEntry';

import { type CalendarGroup, CalendarGroups, type SidebarCalendar } from './CalendarSidebar';
import { useCalendarStore } from './calendarStore';
import { CalendarSurface } from './CalendarSurface';
import { type Feed, type PageCalendar } from './feedSources';
import { berlinDay, loadCalendar } from './loadCalendar';
import { listedSources, SOURCE_IDS, SOURCES } from './sources';

const MY_FEED: Feed = { key: ['calendar'], load: loadCalendar };

/** What the address calls the views. */
const VIEW_BY_NAME: Record<string, string> = {
  tag: 'timeGridDay',
  woche: 'timeGridWeek',
  monat: 'dayGridMonth',
  liste: 'listWeek',
};

/** The day of the mini month is one of the browser, the calendar's is `YYYY-MM-DD`. */
const toLocalDate = (day: string) => new Date(`${day}T00:00`);
const toDay = new Intl.DateTimeFormat('en-CA');

function calendarGroups(
  view: CalendarView | null,
  known: CalendarView['connected']
): CalendarGroup[] {
  const calendar = (source: keyof typeof SOURCES): SidebarCalendar => {
    const { filterLabel, Icon, color } = SOURCES[source];
    const isUnreadable = view?.unavailable.includes(source) ?? false;
    return { id: source, name: filterLabel, Icon, color, isUnreadable };
  };
  const { own, external } = listedSources(view, known);
  return [
    { label: 'Meine Kalender', calendars: own.map(calendar) },
    {
      label: 'Verbundene Kalender',
      calendars: external.map(calendar),
      note: (view || known) && external.length === 0 && (
        <WidgetNote>
          {known ? (
            <Link to="/settings/konnektoren" className="text-foreground underline">
              Verbinde deinen Kalender, um auch diese Termine zu sehen.
            </Link>
          ) : (
            'Ob Kalender verbunden sind, ist gerade nicht bekannt.'
          )}
        </WidgetNote>
      ),
    },
  ];
}

/** „Mein Kalender“ on the whole page, with view and date in the address. */
function CalendarPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Read once; afterwards the calendar leads and the address follows.
  const [initial] = useState(() => {
    const date = isoDaySchema.safeParse(params.get('datum'));
    return {
      view:
        VIEW_BY_NAME[params.get('ansicht') ?? ''] ??
        VIEW_BY_NAME[window.matchMedia('(min-width: 768px)').matches ? 'woche' : 'liste'],
      date: date.success ? date.data : null,
    };
  });
  const [shown, setShown] = useState<{ ansicht: string; datum: string } | null>(null);
  /** The month the mini month shows; it follows the calendar and can be leafed on its own. */
  const [month, setMonth] = useState(() => toLocalDate(initial.date ?? berlinDay(new Date())));
  const onShow = useCallback((view: string, date: Date) => {
    const ansicht = Object.keys(VIEW_BY_NAME).find((name) => VIEW_BY_NAME[name] === view);
    const datum = berlinDay(date);
    setMonth(toLocalDate(datum));
    if (ansicht) setShown({ ansicht, datum });
  }, []);
  const { actions, dialogs } = useNewEntry();
  const hidden = useCalendarStore((state) => state.hidden);
  const calendars: PageCalendar[] = SOURCE_IDS.map((kind) => ({
    id: kind,
    feed: MY_FEED,
    kind,
    color: SOURCES[kind].color,
    isShown: !hidden.includes(kind),
  }));
  const isDesktop = useIsBreakpoint('min', 768);

  // Only when the calendar moves: on the way to another page this one must not write.
  const written = useRef<typeof shown>(null);
  useEffect(() => {
    if (!shown || written.current === shown) return;
    written.current = shown;
    if (params.get('ansicht') === shown.ansicht && params.get('datum') === shown.datum) return;
    setParams(shown, { replace: true });
  }, [shown, params, setParams]);

  const sidebar = ({
    view,
    connected,
    gotoDate,
  }: {
    view: CalendarView | null;
    connected: CalendarView['connected'];
    gotoDate: (day: string) => void;
  }) =>
    // On a phone there is no room beside the calendar, so only the selection stands above it.
    isDesktop ? (
      <aside
        aria-label="Kalenderauswahl"
        className="flex w-60 shrink-0 flex-col gap-4 overflow-y-auto"
      >
        <Calendar
          mode="single"
          required
          showWeekNumber
          className="p-0 [--cell-size:--spacing(7)]"
          selected={shown ? toLocalDate(shown.datum) : undefined}
          month={month}
          onMonthChange={setMonth}
          onSelect={(day) => {
            const datum = toDay.format(day);
            gotoDate(datum);
            // Within the shown range the calendar does not move and reports nothing.
            setShown((current) => current && { ...current, datum });
          }}
        />
        <CalendarGroups groups={calendarGroups(view, connected)} />
      </aside>
    ) : (
      <CalendarGroups groups={calendarGroups(view, connected)} isCompact />
    );

  return (
    <div className="flex h-dvh flex-col bg-background px-4 pb-4 max-md:px-2 max-md:pb-2">
      <div className="-mx-4">
        <FloatingEditorHeader
          inline
          start={
            <FloatingPill className="min-w-0">
              {/* Not one step back in history: writing the address counts as a step too. */}
              <PillButton
                aria-label="Zurück zur Kalender-Liste"
                onClick={() => void navigate(CALENDAR_PATH)}
              >
                <FiArrowLeft />
              </PillButton>
              <PillTitle title="Mein Kalender" />
            </FloatingPill>
          }
          end={
            <ActionMenu actions={actions}>
              {/* On the list it floats over the foot of a phone, where here the calendar is. */}
              <NewButton className="max-md:static max-md:translate-x-0 max-md:shadow-none" />
            </ActionMenu>
          }
        />
      </div>
      <CalendarSurface
        main={MY_FEED}
        calendars={calendars}
        initialView={initial.view}
        initialDate={initial.date}
        onShow={onShow}
        sidebar={sidebar}
      />
      {dialogs}
    </div>
  );
}

function CalendarRoute() {
  return (
    <ConfirmDialogProvider>
      <CalendarPage />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(CalendarRoute, { title: 'Mein Kalender' });
