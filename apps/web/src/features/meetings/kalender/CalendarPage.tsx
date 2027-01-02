import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import {
  type CalendarEntry,
  type CalendarEvent,
  type CalendarSubscription,
  type CalendarView,
  type OwnCalendar,
} from '@gruenerator/contracts';
import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
  PillTitle,
} from '@gruenerator/shared/components/EditorChrome';
import { appointmentProjectRef, berlinDay, extractSlugSuffix } from '@gruenerator/shared/utils';
import {
  austrianLocale,
  Badge,
  Calendar,
  cn,
  ConfirmDialogProvider,
  NewButton,
  toast,
  useConfirm,
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { FiArrowLeft, FiMoreHorizontal } from 'react-icons/fi';
import { PiListChecks } from 'react-icons/pi';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { ActionMenu, type MenuAction } from '../../../components/common/ActionMenu';
import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import { useMayUseTool } from '../../../config/adminToolsGate';
import { useAuthStore } from '../../../stores/authStore';
import { isEmbedded } from '../../../utils/platform';
import { CALENDAR_PATH, TEST_PHASE } from '../paths';
import { NEW_POLL_PATH } from '../termine/paths';
import { messageOf } from '../useMeetings';

import { type AddWay } from './AddCalendarDialog';
import { calendarGroups } from './calendarGroups';
import { CalendarPageDialogs, type PageDialog } from './CalendarPageDialogs';
import { CalendarPicker } from './CalendarPicker';
import { CalendarGroups } from './CalendarSidebar';
import { type CalendarHandle, CalendarSurface } from './CalendarSurface';
import { CompactFooter, CompactHeader, RoundNewButton, ViewTabs } from './CompactChrome';
import { type EventDraft, EventDialog, type EventPlaces } from './EventDialog';
import { berlinWall, defaultTimes, type EventChange, type EventTimes } from './eventTimes';
import { useCalendarLayout } from './layout';
import { useCalendarProjects } from './projects';
import { toLocalDate, useCalendarAddress } from './useCalendarAddress';
import { useDeleteCalendar, OWN_CALENDARS_KEY, useOwnCalendars } from './useOwnCalendars';
import { usePageCalendars } from './usePageCalendars';
import { useRemoveSubscription } from './useSubscriptions';

/**
 * On the list it floats over the foot of a phone, where here the calendar is. Without its caret
 * there is room for the title.
 */
const NEW_BUTTON =
  'max-md:static max-md:translate-x-0 max-md:px-4 max-md:shadow-none max-md:[&>svg:last-child]:hidden';

const toDay = new Intl.DateTimeFormat('en-CA');

/**
 * „Mein Kalender“, or with a slug the calendar of that project, on the whole page, with view
 * and date in the address.
 */
function CalendarPage({ slug }: { slug: string | null }) {
  const mayPoll = useMayUseTool('terminumfragen');
  const navigate = useNavigate();
  const projects = useCalendarProjects();
  const [missing, setMissing] = useState<string | null>(null);
  /** Null until an answer says which there are. */
  const [subscriptions, setSubscriptions] = useState<CalendarView['subscriptions'] | null>(null);
  const [dialog, setDialog] = useState<PageDialog | null>(null);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((current) => current + 1);
  const [change, setChange] = useState<EventChange | null>(null);
  const changed = (next: EventChange) => {
    setChange(next);
    reload();
  };
  const newButton = useRef<HTMLButtonElement>(null);
  const layout = useCalendarLayout();
  const [isPicking, setPicking] = useState(false);
  const pickerButton = useRef<HTMLButtonElement>(null);
  /** The calendar is moved to an appointment opened by its address. */
  const [goto, setGoto] = useState<string | null>(null);
  const clicked = useRef<string | null>(null);
  const showAppointment = useCallback((event: CalendarEvent) => {
    if (clicked.current === event.id) return;
    setGoto(event.allDay ? event.firstDay : berlinWall(event.startsAt).slice(0, 10));
  }, []);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const removal = useRemoveSubscription();
  const own = useOwnCalendars();
  const ownCalendars = own.data ?? [];
  const deletion = useDeleteCalendar();
  const createButton = useRef<HTMLButtonElement>(null);
  const create = () => setDialog({ kind: 'create' });
  const deleteCalendar = async ({ id, name }: OwnCalendar) => {
    const isSure = await confirm({
      title: `„${name}“ löschen?`,
      description: 'Die Termine darin wandern nach „Termine“.',
      confirmLabel: 'Löschen',
    });
    if (!isSure) return;
    deletion.mutate(id, {
      onSuccess: () => {
        // Its menu, which had the focus, goes with it; a closed selection has only its button.
        (createButton.current ?? pickerButton.current)?.focus();
        reload();
      },
      onError: (error) => toast.error(messageOf(error)),
    });
  };
  const ownActionsOf = (id: string): MenuAction[] => {
    const calendar = ownCalendars.find((other) => other.id === id)!;
    return [
      {
        label: 'Umbenennen',
        opensDialog: true,
        run: () => setDialog({ kind: 'rename-own', calendar }),
      },
      { label: 'Löschen', opensDialog: true, run: () => void deleteCalendar(calendar) },
    ];
  };
  const addButton = useRef<HTMLButtonElement>(null);
  const add = (way: AddWay) => setDialog({ kind: 'add', way });
  const remove = async ({ id, name }: CalendarSubscription) => {
    const isSure = await confirm({
      title: `„${name}“ entfernen?`,
      description:
        'Die Termine dieses Kalenders verschwinden hier. Beim ursprünglichen Dienst bleibt alles erhalten.',
      confirmLabel: 'Entfernen',
    });
    if (!isSure) return;
    removal.mutate(id, {
      onSuccess: () => {
        // Its menu, which had the focus, goes with it; a closed selection has only its button.
        (addButton.current ?? pickerButton.current)?.focus();
        setSubscriptions((current) => current?.filter((other) => other.id !== id) ?? null);
        reload();
      },
      onError: (error) => toast.error(messageOf(error)),
    });
  };
  const actionsOf = (subscription: CalendarSubscription): MenuAction[] => [
    {
      label: 'Umbenennen',
      opensDialog: true,
      run: () => setDialog({ kind: 'rename', subscription }),
    },
    { label: 'Entfernen', opensDialog: true, run: () => void remove(subscription) },
  ];
  const moreActions: MenuAction[] = [
    { label: 'Als Datei laden (.ics)', opensDialog: true, run: () => setDialog({ kind: 'file' }) },
    { label: 'Link zum Abonnieren', opensDialog: true, run: () => setDialog({ kind: 'link' }) },
    { label: 'Erinnerungen', opensDialog: true, run: () => setDialog({ kind: 'reminders' }) },
  ];
  /** Only what adds to a calendar; a new poll is the person's own, so not in a project's. */
  const newActions: MenuAction[] = [
    { label: 'Termin', opensDialog: true, run: () => newEvent(defaultTimes(shownDay())) },
    ...(mayPoll && !slug
      ? [{ label: SCHEDULE_POLL_COPY.name, run: () => void navigate(NEW_POLL_PATH) }]
      : []),
    { label: 'Kalender anlegen', opensDialog: true, run: create },
    { label: 'Kalender abonnieren', opensDialog: true, run: () => add('link') },
    { label: 'Kalender importieren', opensDialog: true, run: () => add('file') },
  ];
  const onView = useCallback(
    (view: CalendarView) => {
      const known = queryClient.getQueryData<OwnCalendar[]>(OWN_CALENDARS_KEY);
      // An own calendar added elsewhere since the list was read.
      const isNewer =
        !!known &&
        view.entries.some(
          ({ source, calendarId }) =>
            source === 'event' && calendarId && !known.some(({ id }) => id === calendarId)
        );
      if (isNewer) {
        void queryClient.invalidateQueries(
          { queryKey: OWN_CALENDARS_KEY },
          { cancelRefetch: false }
        );
      }
      // An answer that could not read any of them does not say that there are none.
      if (view.subscriptions.length === 0 && view.unavailable.includes('subscription')) return;
      setSubscriptions(view.subscriptions);
    },
    [queryClient]
  );
  const { project, main, calendars, unknown } = usePageCalendars({
    slug,
    projects,
    own,
    subscriptions,
  });
  const { initial, shown, setShown, month, setMonth, onShow, shownDay, openedId, openEvent } =
    useCalendarAddress(layout.kind);
  // Closed: the same address, opened again, has to move the calendar again.
  if (!openedId && goto !== null) setGoto(null);
  useEffect(() => {
    if (!openedId) clicked.current = null;
  }, [openedId]);
  const title = slug ? (project?.name ?? 'Projektkalender') : 'Mein Kalender';
  const places: EventPlaces = { own: ownCalendars, projects: projects.listed };
  /** A new appointment lies where the person is: the project of the page, else „Termine“. */
  const newEvent = (times: EventTimes) => {
    // On a project's page not before the project is known.
    if (slug && !project) return;
    const place: EventDraft['place'] = project
      ? { kind: 'project', groupId: project.id }
      : { kind: 'own', calendarId: null };
    setDialog({ kind: 'event', draft: { times, place } });
  };
  const locale = useAuthStore((state) => state.locale);
  /** The project an appointment lies in, as its address says. */
  const projectOf = ({ source, path }: CalendarEntry) => {
    const ref = source === 'event' && path ? appointmentProjectRef(path) : null;
    if (!ref) return null;
    const suffix = extractSlugSuffix(ref) ?? ref;
    return projects.all.find((g) => g.id === ref || g.slug_suffix === suffix)?.name ?? null;
  };

  const groupsOf = ({ view, connected }: CalendarHandle) =>
    calendarGroups({
      slug,
      calendars,
      view,
      connected,
      subscriptions: subscriptions ?? [],
      hasNoProjects: projects.query.isError && !projects.query.data,
      colorAction: (id, name) => ({
        label: 'Farbe ändern',
        opensDialog: true,
        run: () => setDialog({ kind: 'color', id, name }),
      }),
      actionsOf,
      onAdd: () => add('link'),
      addButton,
      ownActionsOf,
      onCreate: create,
      createButton,
    });

  const day = shown?.datum ?? initial.date ?? berlinDay(new Date());
  // Within the shown range the calendar does not move and reports nothing.
  const chooseDay = (datum: string) => setShown((current) => current && { ...current, datum });

  const sidebar = (calendar: CalendarHandle) =>
    layout.kind === 'desktop' && (
      <aside
        aria-label="Kalenderauswahl"
        // The padding keeps focus rings from being cut off where it scrolls.
        className="-mx-1 -mt-1 flex w-62 shrink-0 flex-col gap-4 overflow-y-auto px-1 pt-1"
      >
        <Calendar
          mode="single"
          required
          showWeekNumber
          {...(locale === 'de-AT' && { locale: austrianLocale })}
          className="p-0 [--cell-size:--spacing(7)]"
          selected={shown ? toLocalDate(shown.datum) : undefined}
          month={month}
          onMonthChange={setMonth}
          onSelect={(chosen) => calendar.gotoDate(toDay.format(chosen))}
        />
        <CalendarGroups groups={groupsOf(calendar)} />
      </aside>
    );

  const more = (
    <ActionMenu actions={moreActions}>
      <PillButton
        aria-label="Weitere Kalenderfunktionen"
        {...(layout.kind !== 'desktop' && { className: 'size-11! rounded-full!' })}
      >
        <FiMoreHorizontal />
      </PillButton>
    </ActionMenu>
  );
  /** A project's calendar has one thing to add: no menu. */
  const withNewMenu = (button: ReactNode) =>
    slug ? project && button : <ActionMenu actions={newActions}>{button}</ActionMenu>;
  const addInProject = slug ? () => newEvent(defaultTimes(shownDay())) : undefined;
  const headerNew = withNewMenu(
    <NewButton
      ref={newButton}
      // In a project no caret: it opens the dialog, not a menu.
      className={slug ? `${NEW_BUTTON} [&>svg:last-child]:hidden` : NEW_BUTTON}
      onClick={addInProject}
    />
  );
  const hasRoundNew = layout.kind === 'phone' || (layout.kind === 'tablet' && layout.isPortrait);

  const header = (calendar: CalendarHandle) => (
    <CompactHeader
      name={title}
      subtitle={slug ? `${TEST_PHASE} · ${title}` : TEST_PHASE}
      day={day}
      today={berlinDay(new Date())}
      locale={locale}
      onBack={() => void navigate(CALENDAR_PATH)}
      onDay={calendar.gotoDate}
      steps={layout.kind === 'tablet' ? { prev: calendar.prev, next: calendar.next } : null}
      tabs={
        layout.kind === 'tablet' && (
          <ViewTabs
            kind="tablet"
            view={calendar.viewName}
            onView={calendar.changeView}
            className="h-12"
            triggerClassName="min-w-11 px-2.5 lg:px-4"
          />
        )
      }
      picker={
        <CalendarPicker
          isSheet={layout.kind === 'phone'}
          isOpen={isPicking}
          onOpenChange={setPicking}
          groups={groupsOf(calendar)}
        >
          <PillButton
            ref={pickerButton}
            aria-label="Kalender auswählen"
            className="size-11! rounded-full! [&_svg]:size-6!"
          >
            <PiListChecks />
          </PillButton>
        </CalendarPicker>
      }
      more={more}
      action={!hasRoundNew && headerNew}
    />
  );

  const footer = (calendar: CalendarHandle) =>
    hasRoundNew && (
      <CompactFooter
        tabs={
          layout.kind === 'phone' && (
            <ViewTabs
              kind="phone"
              view={calendar.viewName}
              onView={calendar.changeView}
              className="pointer-events-auto h-14 min-w-fit flex-1"
              triggerClassName="flex-1 text-base"
              listClassName="p-1"
            />
          )
        }
        action={withNewMenu(<RoundNewButton ref={newButton} onClick={addInProject} />)}
      />
    );

  if (missing) {
    return (
      <div className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-background p-6 text-center">
        <h1 className="m-0 text-2xl">Kalender</h1>
        <p className="m-0">{missing}</p>
        {/* In the app the list is a native screen under this page. */}
        {!isEmbedded() && (
          <Link
            to={CALENDAR_PATH}
            className="font-bold text-primary-700 underline dark:text-primary-200"
          >
            Zu den Terminen
          </Link>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex h-dvh flex-col bg-background px-4 max-md:px-2',
        // Below the desktop the calendar runs to the foot, under what lies over it.
        layout.kind === 'desktop' && 'pb-4'
      )}
    >
      {layout.kind === 'desktop' && (
        // As wide as the page: the header brings its own padding.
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
                <PillTitle title={title} />
                <Badge variant="outline" className="mr-2">
                  {TEST_PHASE}
                </Badge>
              </FloatingPill>
            }
            end={
              <>
                <FloatingPill>{more}</FloatingPill>
                {headerNew}
              </>
            }
          />
        </div>
      )}
      <CalendarSurface
        main={main}
        calendars={calendars}
        unknown={unknown}
        onMissing={setMissing}
        initialView={initial.view}
        initialDate={initial.date}
        layout={layout}
        day={day}
        onDay={chooseDay}
        header={header}
        footer={footer}
        onView={onView}
        onShow={onShow}
        revision={revision}
        change={change}
        goto={goto}
        isEntering={dialog?.kind === 'event'}
        {...(!slug && { projectOf })}
        onOpenEvent={(id) => {
          clicked.current = id;
          openEvent(id);
        }}
        onSelect={newEvent}
        sidebar={sidebar}
      />
      {openedId ? (
        <EventDialog
          key={openedId}
          id={openedId}
          draft={null}
          places={places}
          onChanged={changed}
          onLoaded={showAppointment}
          focusAfterWrite={newButton}
          onClose={() => openEvent(null)}
        />
      ) : (
        dialog?.kind === 'event' && (
          <EventDialog
            id={null}
            draft={dialog.draft}
            places={places}
            onChanged={changed}
            focusAfterWrite={newButton}
            onClose={() => setDialog(null)}
          />
        )
      )}
      <CalendarPageDialogs
        dialog={dialog}
        slug={slug}
        ownCalendars={ownCalendars}
        onAdded={reload}
        onRenamedSubscription={(id, name) => {
          setSubscriptions(
            (current) =>
              current?.map((other) => (other.id === id ? { ...other, name } : other)) ?? null
          );
          reload();
        }}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}

function CalendarRoute() {
  const { projekt = null } = useParams();
  // Another calendar starts afresh.
  return (
    <ConfirmDialogProvider>
      <CalendarPage key={projekt ?? ''} slug={projekt} />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(CalendarRoute, { title: 'Kalender' });
