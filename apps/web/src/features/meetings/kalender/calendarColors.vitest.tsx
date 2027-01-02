import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, type userEvent } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import {
  calendarGet,
  project,
  projectApi,
  projectsAre,
  projectView,
  ownCalendarsAre,
  signInAsAdmin,
} from './testProjects';

vi.mock('../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const API = 'http://localhost/api/calendar';
const QUERY = '?ansicht=liste&datum=2027-01-12';

const entry = (over: Partial<CalendarEntry> & Pick<CalendarEntry, 'source' | 'title'>) => ({
  id: `${over.source}:${over.title}`,
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T18:00:00.000Z',
  path: null,
  calendarId: null,
  editable: false,
  ...over,
});

const view: CalendarView = {
  entries: [
    entry({ source: 'poll', title: 'Klausur' }),
    entry({ source: 'subscription', title: 'Kreistag', calendarId: 'id-Kreis' }),
  ],
  unavailable: [],
  connected: [],
  subscriptions: [{ id: 'id-Kreis', name: 'Kreis', kind: 'link', status: 'ok' }],
};

const NAMES = ['Aachen', 'Bonn', 'Celle'];
let calls = 0;

async function mount(route = `/meetings/kalender/mein${QUERY}`) {
  const rendered = renderWithProviders(
    <Routes>
      <Route path="/meetings/kalender/mein" element={<CalendarPage />} />
      <Route path="/meetings/kalender/:projekt" element={<CalendarPage />} />
    </Routes>,
    { route }
  );
  await act(async () => {});
  await screen.findByRole('checkbox', { name: SCHEDULE_POLL_COPY.plural });
  return rendered;
}

type UserEvent = ReturnType<typeof userEvent.setup>;
/** Also behind the open dialog, which hides the page from the accessibility tree. */
const box = (name: string) => screen.getByRole('checkbox', { name, hidden: true });
/** The colour of the checkbox, the name of its token. */
const colorOf = (name: string) =>
  /--calendar-([a-z]+)\)/.exec(box(name).style.getPropertyValue('--calendar'))?.[1] ?? null;
/** The colour the entry with this title is drawn in. */
const paintOf = (title: string) => {
  const painted = screen.getByTitle(title).closest<HTMLElement>('[style*="--kalender-"]')!;
  const variable = /var\((--kalender-[\w-]+)[,)]/.exec(painted.getAttribute('style')!)![1]!;
  const sheet = document.querySelector('style[data-calendar-colors]')!.textContent!;
  return new RegExp(`${variable}:var\\(--calendar-([a-z]+)\\)`).exec(sheet)?.[1] ?? null;
};
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const openColors = async (user: UserEvent, name: string) => {
  await user.click(screen.getByRole('button', { name: `Aktionen für ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: 'Farbe ändern' }));
  return screen.findByRole('dialog', { name: 'Farbe ändern' });
};
const radio = (dialog: HTMLElement, name: string) => within(dialog).getByRole('radio', { name });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  signInAsAdmin();
  server.use(ownCalendarsAre());
  useCalendarStore.setState({ hidden: [], projects: [], colors: {}, holding: [], chosen: {} });
  localStorage.clear();
  window.innerWidth = 1280;
  calls = 0;
  server.use(
    projectsAre(...NAMES.map((name) => project(name))),
    calendarGet(API, () => {
      calls += 1;
      return HttpResponse.json(view);
    }),
    ...NAMES.map((name) =>
      calendarGet(projectApi(`id-${name}`), () => {
        calls += 1;
        return HttpResponse.json(
          projectView([entry({ source: 'recording', title: `Treffen ${name}` })])
        );
      })
    )
  );
});

describe('the colour a calendar is given', () => {
  it('has none before the first tick, then one of its own that it keeps', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag · Kreis');
    expect(colorOf('Aachen')).toBeNull();
    const kreis = colorOf('Kreis');
    expect(kreis).not.toBeNull();

    await user.click(box('Aachen'));
    await user.click(box('Bonn'));
    await screen.findByTitle('Treffen Bonn · Bonn');

    const [aachen, bonn] = [colorOf('Aachen'), colorOf('Bonn')];
    const fixed = ['Aufnahmen', SCHEDULE_POLL_COPY.plural, 'Aufgaben', 'Termine'].map(colorOf);
    expect(fixed).toEqual(['green', 'purple', 'yellow', 'brown']);
    const all = [...fixed, kreis, aachen, bonn];
    expect(new Set(all).size).toBe(all.length);
    expect(paintOf('Treffen Aachen · Aachen')).toBe(aachen);
    expect(paintOf('Kreistag · Kreis')).toBe(kreis);

    await user.click(box('Aachen'));
    expect(colorOf('Aachen')).toBe(aachen);
    await user.click(box('Aachen'));
    expect(colorOf('Aachen')).toBe(aachen);
    expect(colorOf('Bonn')).toBe(bonn);
  });

  it('loads nothing again when a colour is given', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag · Kreis');
    await user.click(box('Aachen'));
    await screen.findByTitle('Treffen Aachen · Aachen');
    await settle();
    expect(calls).toBe(2);

    await user.click(box('Bonn'));
    await screen.findByTitle('Treffen Bonn · Bonn');
    await settle();
    expect(calls).toBe(3);
  });

  it('keeps stored ticks of an older version and colours them in sidebar order', async () => {
    localStorage.setItem(
      'gruenerator-kalender',
      JSON.stringify({
        state: { hidden: ['card'], projects: ['id-Bonn', 'id-Aachen'] },
        version: 2,
      })
    );
    await act(async () => void (await useCalendarStore.persist.rehydrate()));
    await mount();
    await screen.findByTitle('Treffen Bonn · Bonn');

    expect(box('Aufgaben')).not.toBeChecked();
    expect(box('Aachen')).toBeChecked();
    expect([colorOf('Aachen'), colorOf('Bonn')]).toEqual(['indigo', 'orange']);
  });
});

/** Stores a state as another tab or an older version would have left it. */
const stored = async (state: object, version = 3) => {
  localStorage.setItem('gruenerator-kalender', JSON.stringify({ state, version }));
  await act(async () => void (await useCalendarStore.persist.rehydrate()));
};
/** An answer that waits until the test lets it go. */
const held = () => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => (release = resolve));
  return { wait, release: () => release() };
};

/** Chosen for the kinds, so of the automatic colours only indigo is left over. */
const ALL_BUT_INDIGO = {
  recording: 'orange',
  poll: 'teal',
  card: 'pink',
  event: 'olive',
  'google-calendar': 'red',
  'microsoft-calendar': 'grey',
} as const;

describe('keeping the colours', () => {
  it('writes to storage only when there is a new one', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag · Kreis');
    await user.click(box('Aachen'));
    await screen.findByTitle('Treffen Aachen · Aachen');
    await settle();
    const written = vi.spyOn(Storage.prototype, 'setItem');

    const dialog = await openColors(user, 'Kreis');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await settle();

    expect(written.mock.calls.filter(([key]) => key === 'gruenerator-kalender')).toEqual([]);
    written.mockRestore();
  });

  it('frees the colour of a ticked project that no longer exists', async () => {
    useCalendarStore.setState({
      projects: ['gone'],
      holding: ['gone'],
      colors: { gone: 'indigo' },
      chosen: ALL_BUT_INDIGO,
    });
    await mount();
    await screen.findByTitle('Kreistag · Kreis');

    expect(colorOf('Kreis')).toBe('indigo');
  });

  it('leaves a held subscription its colour while the list is still unknown', async () => {
    const gate = held();
    server.use(
      calendarGet(API, async () => {
        await gate.wait;
        return HttpResponse.json(view);
      })
    );
    useCalendarStore.setState({
      holding: ['subscription:id-Kreis'],
      colors: { 'subscription:id-Kreis': 'indigo' },
      chosen: ALL_BUT_INDIGO,
    });
    const { user } = await mount();

    await user.click(await screen.findByRole('checkbox', { name: 'Aachen' }));
    expect(colorOf('Aachen')).toBe('orange');

    gate.release();
    await screen.findByTitle('Kreistag · Kreis');
    expect(colorOf('Kreis')).toBe('indigo');
  });

  it('colours in sidebar order also when the subscriptions arrive first', async () => {
    const gate = held();
    server.use(
      http.get('http://localhost/api/auth/groups', async () => {
        await gate.wait;
        return HttpResponse.json({ success: true, groups: NAMES.map((name) => project(name)) });
      })
    );
    await stored({ hidden: [], projects: ['id-Bonn', 'id-Aachen'] }, 2);
    await mount();
    await screen.findByTitle('Kreistag · Kreis');

    gate.release();
    await screen.findByTitle('Treffen Bonn · Bonn');

    expect(['Aachen', 'Bonn', 'Kreis'].map(colorOf)).toEqual(['indigo', 'orange', 'teal']);
  });

  it('drops what it cannot read from storage', async () => {
    await stored({
      hidden: 'card',
      projects: [1, 'id-Aachen'],
      colors: { 'id-Aachen': 'mauve', 'subscription:id-Kreis': 'teal' },
      holding: null,
      chosen: { poll: 'ultraviolet' },
    });
    await mount();
    await screen.findByTitle('Treffen Aachen · Aachen');

    expect(box('Aufgaben')).toBeChecked();
    expect(box('Aachen')).toBeChecked();
    expect(colorOf('Aachen')).toBe('indigo');
    expect(colorOf('Kreis')).toBe('teal');
    expect(colorOf(SCHEDULE_POLL_COPY.plural)).toBe('purple');
  });

  it('names the subscribed calendar in its entries', async () => {
    await mount();

    const entry = await screen.findByTitle('Kreistag · Kreis');
    expect(entry).toHaveTextContent('Abonnierter Kalender, Kalender Kreis: Kreistag');
    expect(entry).toHaveTextContent('· Kreis');
  });
});

describe('the colour a person chooses', () => {
  it('recolours without a request, survives a reload and goes back to automatic', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag · Kreis');
    const automatic = colorOf('Kreis');
    await settle();
    const before = calls;

    let dialog = await openColors(user, 'Kreis');
    expect(radio(dialog, 'Automatisch')).toBeChecked();
    // Also the colour of a fixed kind: that is the person's choice.
    await user.click(radio(dialog, 'Grün'));
    expect(radio(dialog, 'Grün')).toBeChecked();
    await settle();
    expect(colorOf('Kreis')).toBe('green');
    expect(colorOf('Aufnahmen')).toBe('green');
    expect(paintOf('Kreistag · Kreis')).toBe('green');
    expect(screen.getByTitle('Kreistag · Kreis')).toBeInTheDocument();
    expect(calls).toBe(before);

    const stored = localStorage.getItem('gruenerator-kalender')!;
    useCalendarStore.setState({ chosen: {} });
    localStorage.setItem('gruenerator-kalender', stored);
    await act(async () => void (await useCalendarStore.persist.rehydrate()));
    expect(colorOf('Kreis')).toBe('green');

    await user.click(radio(dialog, 'Automatisch'));
    await settle();
    expect(colorOf('Kreis')).toBe(automatic);
    expect(paintOf('Kreistag · Kreis')).toBe(automatic);
    expect(calls).toBe(before);
    await user.keyboard('{Escape}');

    dialog = await openColors(user, SCHEDULE_POLL_COPY.plural);
    await user.click(radio(dialog, 'Rot'));
    expect(paintOf('Klausur')).toBe('red');
  });

  it('shows on a calendar never ticked and is avoided by the automatic one', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag · Kreis');
    let dialog = await openColors(user, 'Celle');
    await user.click(radio(dialog, 'Orange'));
    await user.keyboard('{Escape}');
    expect(colorOf('Celle')).toBe('orange');

    dialog = await openColors(user, SCHEDULE_POLL_COPY.plural);
    await user.click(radio(dialog, 'Indigo'));
    await user.keyboard('{Escape}');

    await user.click(box('Celle'));
    await user.click(box('Aachen'));
    expect(['orange', 'indigo']).not.toContain(colorOf('Aachen'));
    expect(colorOf('Celle')).toBe('orange');
  });

  it('can be chosen by keyboard, and the focus comes back', async () => {
    const { user } = await mount();
    const menu = screen.getByRole('button', { name: `Aktionen für ${SCHEDULE_POLL_COPY.plural}` });
    act(() => menu.focus());
    await user.keyboard('{Enter}');
    await screen.findByRole('menuitem', { name: 'Farbe ändern' });
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Farbe ändern' });
    expect(radio(dialog, 'Automatisch')).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(radio(dialog, 'Rot')).toBeChecked();
    expect(colorOf(SCHEDULE_POLL_COPY.plural)).toBe('red');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(menu).toHaveFocus());
  });

  it('has no accessibility violations', async () => {
    const { user, container } = await mount();
    await screen.findByTitle('Kreistag · Kreis');
    expect(await axe(container)).toHaveNoViolations();

    const dialog = await openColors(user, 'Kreis');
    await user.click(radio(dialog, 'Braun'));
    expect(radio(dialog, 'Braun').closest('label')).toHaveAttribute('title', 'Braun');
    expect(await axe(dialog)).toHaveNoViolations();
  });

  it('applies on the page of a project to that page only', async () => {
    server.use(
      calendarGet(projectApi('klima-Ab3xK9'), () =>
        HttpResponse.json(projectView([entry({ source: 'poll', title: 'Klimarunde' })]))
      )
    );
    const first = await mount(`/meetings/kalender/klima-Ab3xK9${QUERY}`);
    await screen.findByTitle('Klimarunde');
    expect(colorOf(SCHEDULE_POLL_COPY.plural)).toBe('purple');

    const dialog = await openColors(first.user, SCHEDULE_POLL_COPY.plural);
    await first.user.click(radio(dialog, 'Pink'));
    await first.user.keyboard('{Escape}');
    expect(colorOf(SCHEDULE_POLL_COPY.plural)).toBe('pink');
    expect(paintOf('Klimarunde')).toBe('pink');
    first.unmount();

    await mount();
    expect(colorOf(SCHEDULE_POLL_COPY.plural)).toBe('purple');
  });
});
