import {
  type CalendarSource,
  type CalendarSubscription,
  type CalendarView,
} from '@gruenerator/contracts';
import { WidgetNote } from '@gruenerator/ui';
import { type Ref } from 'react';
import { PiPlus, PiUsersThree } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { type MenuAction } from '../../../components/common/ActionMenu';
import { plainButton } from '../components/buttons';

import { type CalendarGroup, type SidebarCalendar } from './CalendarSidebar';
import { type PageCalendar } from './feedSources';
import { listedSources, SOURCES } from './sources';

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

/** The sections of the sidebar, with what each calendar can be asked to do. */
export function calendarGroups({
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
      calendars: [
        ...ofKinds(['event']),
        ...ownCalendars,
        ...ofKinds(own.filter((kind) => kind !== 'event')),
      ],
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
