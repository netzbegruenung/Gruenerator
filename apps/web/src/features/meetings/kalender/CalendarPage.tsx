import {
  isoDaySchema,
  type CalendarEntry,
  type CalendarEvent,
  type CalendarSource,
  type CalendarSubscription,
  type CalendarView,
  CALENDAR_SUBSCRIPTION_NAME_MAX,
  calendarColorSchema,
  type OwnCalendar,
  CALENDAR_NAME_MAX,
} from '@gruenerator/contracts';
import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
  PillTitle,
} from '@gruenerator/shared/components/EditorChrome';
import { useIsBreakpoint } from '@gruenerator/shared/hooks';
import { appointmentProjectRef, berlinDay, extractSlugSuffix } from '@gruenerator/shared/utils';
import {
  Calendar,
  ConfirmDialogProvider,
  NewButton,
  toast,
  useConfirm,
  WidgetNote,
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { FiArrowLeft, FiMoreHorizontal } from 'react-icons/fi';
import { PiPlus, PiUsersThree } from 'react-icons/pi';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { ActionMenu, type MenuAction } from '../../../components/common/ActionMenu';
import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import { isEmbedded } from '../../../utils/platform';
import { plainButton } from '../components/buttons';
import { NameDialog } from '../components/RenameDialog';
import { CALENDAR_PATH, RECENT_PATH } from '../paths';
import { messageOf } from '../useMeetings';

import { AddCalendarDialog, type AddWay } from './AddCalendarDialog';
import { CalendarDialog } from './CalendarDialog';
import { type CalendarGroup, CalendarGroups, type SidebarCalendar } from './CalendarSidebar';
import { useCalendarStore } from './calendarStore';
import { CalendarSurface } from './CalendarSurface';
import { ColorDialog } from './ColorDialog';
import { assignColors, KIND_COLORS, type CalendarColor } from './colors';
import { type EventDraft, EventDialog, type EventPlaces } from './EventDialog';
import { berlinWall, defaultTimes, type EventChange, type EventTimes } from './eventTimes';
import { FeedDialog, FileDialog } from './ExportDialogs';
import { type Feed, type PageCalendar } from './feedSources';
import { limited } from './limited';
import { calendarKeys, loadCalendar, loadProjectCalendar } from './loadCalendar';
import { useCalendarProjects } from './projects';
import { listedSources, OWN_SOURCES, SOURCE_IDS, SOURCES } from './sources';
import {
  useColorCalendar,
  useDeleteCalendar,
  OWN_CALENDARS_KEY,
  useOwnCalendars,
  useRenameCalendar,
} from './useOwnCalendars';
import { useRemoveSubscription, useRenameSubscription } from './useSubscriptions';

/** On the list it floats over the foot of a phone, where here the calendar is. */
const NEW_BUTTON = 'max-md:static max-md:translate-x-0 max-md:shadow-none';

const MY_FEED: Feed = { key: calendarKeys.mine, load: loadCalendar, project: null };

/** What the address calls the views. */
const VIEW_BY_NAME: Record<string, string> = {
  tag: 'timeGridDay',
  woche: 'timeGridWeek',
  monat: 'dayGridMonth',
  jahr: 'multiMonthYear',
  liste: 'listWeek',
};

/** The day of the mini month is one of the browser, the calendar's is `YYYY-MM-DD`. */
const toLocalDate = (day: string) => new Date(`${day}T00:00`);
const toDay = new Intl.DateTimeFormat('en-CA');

interface GroupsInput {
  /** The slug of the project the page is about; null for „Mein Kalender“. */
  slug: string | null;
  calendars: PageCalendar[];
  view: CalendarView | null;
  connected: CalendarView['connected'];
  /** The last known ones, so they stay while another range loads. */
  subscriptions: CalendarView['subscriptions'];
  /** The list of projects could not be read. */
  hasNoProjects: boolean;
  colorAction: (id: string, name: string) => MenuAction;
  actionsOf: (subscription: CalendarSubscription) => MenuAction[];
  onAdd: () => void;
  addButton: Ref<HTMLButtonElement>;
  ownActionsOf: (calendarId: string) => MenuAction[];
  onCreate: () => void;
  createButton: Ref<HTMLButtonElement>;
}

function calendarGroups({
  slug,
  calendars,
  view,
  connected,
  subscriptions,
  hasNoProjects,
  colorAction,
  actionsOf,
  onAdd,
  addButton,
  ownActionsOf,
  onCreate,
  createButton,
}: GroupsInput): CalendarGroup[] {
  const ofKinds = (kinds: CalendarSource[]): SidebarCalendar[] =>
    calendars.flatMap(({ id, kind, calendarId, color }) => {
      // Own and subscribed calendars are listed by name.
      if (!kind || !kinds.includes(kind) || calendarId) return [];
      const { filterLabel: name, Icon } = SOURCES[kind];
      const isUnreadable = view?.unavailable.includes(kind) ?? false;
      return [{ id, name, Icon, color, isUnreadable, actions: [colorAction(id, name)] }];
    });
  const { own, external } = listedSources(view, connected);
  if (slug) return [{ label: 'Projektkalender', calendars: ofKinds(own) }];

  const ownCalendars: SidebarCalendar[] = calendars.flatMap(
    ({ id, kind, calendarId, name, color }) =>
      kind === 'event' && calendarId && name
        ? [
            {
              id,
              name,
              Icon: SOURCES.event.Icon,
              color,
              isUnreadable: view?.unavailable.includes('event') ?? false,
              actions: [colorAction(id, name), ...ownActionsOf(calendarId)],
            },
          ]
        : []
  );
  const subscribed: SidebarCalendar[] = calendars.flatMap(({ id, calendarId, color }) => {
    const subscription = subscriptions.find((other) => other.id === calendarId);
    if (!subscription) return [];
    const status = view?.subscriptions.find((other) => other.id === calendarId)?.status;
    // All of them failed at once, so none has a status of its own.
    const isAllUnread = !!view?.unavailable.includes('subscription') && !view.subscriptions.length;
    return [
      {
        id,
        name: subscription.name,
        Icon: SOURCES.subscription.Icon,
        color,
        isUnreadable: status === 'unavailable' || isAllUnread,
        isIncomplete: status === 'incomplete',
        actions: [colorAction(id, subscription.name), ...actionsOf(subscription)],
      },
    ];
  });
  const projects = calendars.flatMap(({ id, kind, feed, color }) =>
    kind
      ? []
      : [
          {
            id,
            name: feed.project ?? '',
            Icon: PiUsersThree,
            color,
            isUnreadable: false,
            isOptIn: true,
            actions: [colorAction(id, feed.project ?? '')],
          },
        ]
  );
  return [
    {
      label: 'Meine Kalender',
      calendars: [...ofKinds(own), ...ownCalendars],
      note: (
        <button
          ref={createButton}
          type="button"
          className={`${plainButton} self-start`}
          onClick={onCreate}
        >
          <PiPlus aria-hidden className="size-4" />
          Kalender anlegen
        </button>
      ),
    },
    ...(projects.length > 0 || hasNoProjects
      ? [
          {
            label: 'Projekte',
            calendars: projects,
            note: hasNoProjects && (
              <WidgetNote>Deine Projekte konnten nicht geladen werden.</WidgetNote>
            ),
          },
        ]
      : []),
    {
      label: 'Abonnierte Kalender',
      calendars: subscribed,
      note: (
        <button
          ref={addButton}
          type="button"
          className={`${plainButton} self-start`}
          onClick={onAdd}
        >
          <PiPlus aria-hidden className="size-4" />
          Kalender hinzufügen
        </button>
      ),
    },
    {
      label: 'Verbundene Kalender',
      calendars: ofKinds(external),
      note: (view || connected) && external.length === 0 && (
        <WidgetNote>
          {connected ? (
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

type PageDialog =
  | { kind: 'color'; id: string; name: string }
  | { kind: 'create' }
  | { kind: 'rename-own'; calendar: OwnCalendar }
  | { kind: 'event'; draft: EventDraft }
  | { kind: 'add'; way: AddWay }
  | { kind: 'rename'; subscription: CalendarSubscription }
  | { kind: 'file' }
  | { kind: 'link' };

function RenameCalendarDialog({
  subscription: { id, name },
  onRenamed,
  onClose,
}: {
  subscription: CalendarSubscription;
  onRenamed: (name: string) => void;
  onClose: () => void;
}) {
  const rename = useRenameSubscription(id, onRenamed);
  return (
    <NameDialog
      title="Kalender umbenennen"
      initial={name}
      maxLength={CALENDAR_SUBSCRIPTION_NAME_MAX}
      rename={rename}
      onClose={onClose}
    />
  );
}

function RenameOwnDialog({
  calendar: { id, name },
  onClose,
}: {
  calendar: OwnCalendar;
  onClose: () => void;
}) {
  const rename = useRenameCalendar(id);
  return (
    <NameDialog
      title="Kalender umbenennen"
      initial={name}
      maxLength={CALENDAR_NAME_MAX}
      rename={rename}
      onClose={onClose}
    />
  );
}

/**
 * „Mein Kalender“, or with a slug the calendar of that project, on the whole page, with view
 * and date in the address.
 */
function CalendarPage({ slug }: { slug: string | null }) {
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
  const hidden = useCalendarStore((state) => state.hidden);
  const ticked = useCalendarStore((state) => state.projects);
  const colors = useCalendarStore((state) => state.colors);
  const holding = useCalendarStore((state) => state.holding);
  const chosen = useCalendarStore((state) => state.chosen);
  const keepColors = useCalendarStore((state) => state.keepColors);
  const chooseColor = useCalendarStore((state) => state.chooseColor);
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
  const colorCalendar = useColorCalendar();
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
        // Its menu, which had the focus, goes with it.
        createButton.current?.focus();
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
        // Its menu, which had the focus, goes with it.
        addButton.current?.focus();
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
  const exportActions: MenuAction[] = [
    { label: 'Als Datei laden (.ics)', opensDialog: true, run: () => setDialog({ kind: 'file' }) },
    { label: 'Link zum Abonnieren', opensDialog: true, run: () => setDialog({ kind: 'link' }) },
  ];
  /** Only what adds to a calendar. */
  const newActions: MenuAction[] = [
    { label: 'Termin', opensDialog: true, run: () => newEvent(defaultTimes(shownDay())) },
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
  const inAddress = slug && (extractSlugSuffix(slug) ?? slug);
  const project = projects.all.find((g) => g.id === slug || g.slug_suffix === inAddress);
  /** The same for both addresses of a project, and after it is renamed. */
  const projectKey = project?.slug_suffix ?? inAddress;
  // The ticked projects wait for each other, never the own calendar for them.
  const [loadTicked] = useState(() =>
    limited(3, (id: string, from: string, to: string, signal: AbortSignal) => {
      // Its range was left while it waited.
      signal.throwIfAborted();
      return loadProjectCalendar(id, from, to);
    })
  );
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
  const shownDay = () => shown?.datum ?? berlinDay(new Date());

  /** In the address, so a link opens an appointment; opening and closing is no step back. */
  const openedId = params.get('termin');
  const openEvent = (id: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (id) next.set('termin', id);
        else next.delete('termin');
        return next;
      },
      { replace: true }
    );

  const main: Feed = slug
    ? {
        key: calendarKeys.project(slug),
        load: (from, to) => loadProjectCalendar(slug, from, to),
        project: null,
        ...(project && { groupId: project.id }),
      }
    : MY_FEED;
  const ofKind = (kind: CalendarSource): PageCalendar => {
    const id = projectKey ? `project:${projectKey}:${kind}` : kind;
    const color = KIND_COLORS[kind];
    return {
      id,
      feed: main,
      kind,
      // „Termine“ holds what is in none of the own calendars.
      ...(kind === 'event' && !slug && { except: ownCalendars.map((other) => other.id) }),
      color,
      isShown: !hidden.includes(id),
    };
  };
  const ofOwn = ({ id, name, color }: OwnCalendar): PageCalendar => ({
    id: `calendar:${id}`,
    feed: main,
    kind: 'event',
    calendarId: id,
    name,
    color,
    isShown: !hidden.includes(`calendar:${id}`),
  });
  const ofProject = ({ id, name }: (typeof projects.listed)[number]): PageCalendar => ({
    id,
    feed: {
      key: calendarKeys.project(id),
      load: (from, to, { signal }) => loadTicked(id, from, to, signal),
      project: name,
      groupId: id,
    },
    kind: null,
    color: null,
    isShown: ticked.includes(id),
  });
  const ofSubscription = ({ id }: CalendarView['subscriptions'][number]): PageCalendar => ({
    id: `subscription:${id}`,
    feed: main,
    kind: 'subscription',
    calendarId: id,
    color: null,
    isShown: !hidden.includes(`subscription:${id}`),
  });
  // The order of the sidebar: an entry of several calendars shows in the first of them.
  const unpainted = slug
    ? OWN_SOURCES.map(ofKind)
    : [
        ...OWN_SOURCES.map(ofKind),
        ...ownCalendars.map(ofOwn),
        ...projects.listed.map(ofProject),
        ...(subscriptions ?? []).map(ofSubscription),
        ...SOURCE_IDS.filter((kind) => !OWN_SOURCES.includes(kind)).map(ofKind),
      ];
  // Projects and subscribed calendars are given a colour; the kinds have theirs. Subscribed
  // ones after the projects, which stand above them in the sidebar.
  // Not before the own colours are known, which count as taken.
  const isOwnPending = !slug && own.isPending;
  const toPaint = unpainted.filter(
    ({ id, kind, isShown }) =>
      !isOwnPending &&
      isShown &&
      (!kind || (kind === 'subscription' && !projects.query.isPending)) &&
      !chosen[id]
  );
  /** Calendars the page does not list only because it does not know them yet. */
  const notYetListed = slug
    ? []
    : [
        ...(projects.query.data ? [] : ticked),
        ...(subscriptions
          ? []
          : [...holding, ...Object.keys(chosen)].filter(
              (id) => id.startsWith('subscription:') && !hidden.includes(id)
            )),
      ];
  const taken = [
    ...unpainted.flatMap(({ id, name, color, isShown }) =>
      isShown ? (chosen[id] ?? (name ? color : null) ?? []) : []
    ),
    ...[...new Set(notYetListed)].flatMap((id) => chosen[id] ?? colors[id] ?? []),
  ];
  const given = assignColors(
    toPaint.map(({ id }) => id),
    colors,
    new Set(holding),
    taken
  );
  const calendars: PageCalendar[] = unpainted.map((calendar) => ({
    ...calendar,
    color:
      chosen[calendar.id] ?? given[calendar.id] ?? calendar.color ?? colors[calendar.id] ?? null,
  }));
  useEffect(() => keepColors(given));
  const isWaiting = !slug && ticked.length > 0;
  const unknown = {
    isPending: (isWaiting && projects.query.isPending) || isOwnPending,
    problems: [
      ...(isWaiting && projects.query.isError && !projects.query.data
        ? ['Deine Projekte konnten nicht geladen werden. Ihre Termine fehlen hier.']
        : []),
      // A project's page has „Neu“ and the selection only with the project known.
      ...(slug && projects.query.isError && !projects.query.data
        ? ['Deine Projekte konnten nicht geladen werden. Eintragen geht gerade nicht.']
        : []),
      ...(!slug && own.isError && !own.data
        ? ['Deine eigenen Kalender konnten nicht geladen werden. Ihre Termine fehlen hier.']
        : []),
    ],
    retry: () => {
      if (projects.query.isError) void projects.query.refetch();
      if (own.isError) void own.refetch();
    },
  };
  const isDesktop = useIsBreakpoint('min', 768);

  // Only when the calendar moves: on the way to another page this one must not write.
  const written = useRef<typeof shown>(null);
  useEffect(() => {
    if (!shown || written.current === shown) return;
    written.current = shown;
    if (params.get('ansicht') === shown.ansicht && params.get('datum') === shown.datum) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('ansicht', shown.ansicht);
        next.set('datum', shown.datum);
        return next;
      },
      { replace: true }
    );
  }, [shown, params, setParams]);

  /** The project an appointment lies in, as its address says. */
  const projectOf = ({ source, path }: CalendarEntry) => {
    const ref = source === 'event' && path ? appointmentProjectRef(path) : null;
    if (!ref) return null;
    const suffix = extractSlugSuffix(ref) ?? ref;
    return projects.all.find((g) => g.id === ref || g.slug_suffix === suffix)?.name ?? null;
  };

  const sidebar = ({
    view,
    connected,
    gotoDate,
  }: {
    view: CalendarView | null;
    connected: CalendarView['connected'];
    gotoDate: (day: string) => void;
  }) => {
    const groups = calendarGroups({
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
    // On a phone there is no room beside the calendar, so only the selection stands above it.
    return isDesktop ? (
      <aside
        aria-label="Kalenderauswahl"
        // The padding keeps focus rings from being cut off where it scrolls.
        className="-mx-1 flex w-62 shrink-0 flex-col gap-4 overflow-y-auto px-1"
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
        <CalendarGroups groups={groups} />
      </aside>
    ) : (
      <CalendarGroups groups={groups} isCompact />
    );
  };

  const ofDialog =
    dialog?.kind === 'color'
      ? ownCalendars.find(({ id }) => `calendar:${id}` === dialog.id)
      : undefined;

  if (missing) {
    return (
      <div className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-background p-6 text-center">
        <h1 className="m-0 text-2xl">Kalender</h1>
        <p className="m-0">{missing}</p>
        {/* In the app the list is a native screen under this page. */}
        {!isEmbedded() && (
          <Link
            to={RECENT_PATH}
            className="font-bold text-primary-700 underline dark:text-primary-200"
          >
            Zu den Terminen
          </Link>
        )}
      </div>
    );
  }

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
              <PillTitle title={title} />
            </FloatingPill>
          }
          end={
            <>
              <FloatingPill>
                <ActionMenu actions={exportActions}>
                  <PillButton aria-label="Kalender teilen und exportieren">
                    <FiMoreHorizontal />
                  </PillButton>
                </ActionMenu>
              </FloatingPill>
              {slug ? (
                // One thing to add: no menu.
                project && (
                  <NewButton
                    ref={newButton}
                    // No caret: it opens the dialog, not a menu.
                    className={`${NEW_BUTTON} [&>svg:last-child]:hidden`}
                    onClick={() => newEvent(defaultTimes(shownDay()))}
                  />
                )
              ) : (
                <ActionMenu actions={newActions}>
                  <NewButton ref={newButton} className={NEW_BUTTON} />
                </ActionMenu>
              )}
            </>
          }
        />
      </div>
      <CalendarSurface
        main={main}
        calendars={calendars}
        unknown={unknown}
        onMissing={setMissing}
        initialView={initial.view}
        initialDate={initial.date}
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
      {dialog?.kind === 'color' && (
        <ColorDialog
          name={dialog.name}
          {...(ofDialog
            ? {
                // The colour of an own calendar is stored with it.
                chosen: ofDialog.color,
                colors: calendarColorSchema.options,
                canBeAutomatic: false,
                onChoose: (color: CalendarColor | null) => {
                  const parsed = calendarColorSchema.safeParse(color);
                  if (parsed.success) {
                    colorCalendar.mutate({ id: ofDialog.id, color: parsed.data });
                  }
                },
              }
            : {
                chosen: chosen[dialog.id] ?? null,
                onChoose: (color: CalendarColor | null) => chooseColor(dialog.id, color),
              })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'create' && (
        <CalendarDialog
          taken={ownCalendars.map(({ color }) => color)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'rename-own' && (
        <RenameOwnDialog calendar={dialog.calendar} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'add' && (
        <AddCalendarDialog way={dialog.way} onAdded={reload} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'file' && (
        <FileDialog calendar={slug ?? 'mine'} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'link' && (
        <FeedDialog calendar={slug ?? 'mine'} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'rename' && (
        <RenameCalendarDialog
          subscription={dialog.subscription}
          onRenamed={(name) => {
            setSubscriptions(
              (current) =>
                current?.map((other) =>
                  other.id === dialog.subscription.id ? { ...other, name } : other
                ) ?? null
            );
            reload();
          }}
          onClose={() => setDialog(null)}
        />
      )}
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
