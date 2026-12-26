import { type CalendarEntry, type CalendarView } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { act, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, type userEvent } from '../../../test-utils';

import CalendarPage from './CalendarPage';
import { useCalendarStore } from './calendarStore';
import { calendarGet, project, projectApi, projectsAre, projectView } from './testProjects';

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
  await screen.findByRole('checkbox', { name: 'Umfragen' });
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
  const variable = /var\((--kalender-[\w-]+)\)/.exec(painted.getAttribute('style')!)![1]!;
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
  useCalendarStore.setState({ hidden: [], projects: [], colors: {}, holding: [], chosen: {} });
  localStorage.clear();
  window.innerWidth = 1024;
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
    await screen.findByTitle('Kreistag');
    expect(colorOf('Aachen')).toBeNull();
    const kreis = colorOf('Kreis');
    expect(kreis).not.toBeNull();

    await user.click(box('Aachen'));
    await user.click(box('Bonn'));
    await screen.findByTitle('Treffen Bonn · Bonn');

    const [aachen, bonn] = [colorOf('Aachen'), colorOf('Bonn')];
    const fixed = ['Aufnahmen', 'Umfragen', 'Aufgaben', 'Termine'].map(colorOf);
    expect(fixed).toEqual(['green', 'purple', 'yellow', 'brown']);
    const all = [...fixed, kreis, aachen, bonn];
    expect(new Set(all).size).toBe(all.length);
    expect(paintOf('Treffen Aachen · Aachen')).toBe(aachen);
    expect(paintOf('Kreistag')).toBe(kreis);

    await user.click(box('Aachen'));
    expect(colorOf('Aachen')).toBe(aachen);
    await user.click(box('Aachen'));
    expect(colorOf('Aachen')).toBe(aachen);
    expect(colorOf('Bonn')).toBe(bonn);
  });

  it('loads nothing again when a colour is given', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag');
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

describe('the colour a person chooses', () => {
  it('recolours without a request, survives a reload and goes back to automatic', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag');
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
    expect(paintOf('Kreistag')).toBe('green');
    expect(screen.getByTitle('Kreistag')).toBeInTheDocument();
    expect(calls).toBe(before);

    const stored = localStorage.getItem('gruenerator-kalender')!;
    useCalendarStore.setState({ chosen: {} });
    localStorage.setItem('gruenerator-kalender', stored);
    await act(async () => void (await useCalendarStore.persist.rehydrate()));
    expect(colorOf('Kreis')).toBe('green');

    await user.click(radio(dialog, 'Automatisch'));
    await settle();
    expect(colorOf('Kreis')).toBe(automatic);
    expect(paintOf('Kreistag')).toBe(automatic);
    expect(calls).toBe(before);
    await user.keyboard('{Escape}');

    dialog = await openColors(user, 'Umfragen');
    await user.click(radio(dialog, 'Rot'));
    expect(paintOf('Klausur')).toBe('red');
  });

  it('shows on a calendar never ticked and is avoided by the automatic one', async () => {
    const { user } = await mount();
    await screen.findByTitle('Kreistag');
    let dialog = await openColors(user, 'Celle');
    await user.click(radio(dialog, 'Orange'));
    await user.keyboard('{Escape}');
    expect(colorOf('Celle')).toBe('orange');

    dialog = await openColors(user, 'Umfragen');
    await user.click(radio(dialog, 'Indigo'));
    await user.keyboard('{Escape}');

    await user.click(box('Celle'));
    await user.click(box('Aachen'));
    expect(['orange', 'indigo']).not.toContain(colorOf('Aachen'));
    expect(colorOf('Celle')).toBe('orange');
  });

  it('can be chosen by keyboard, and the focus comes back', async () => {
    const { user } = await mount();
    const menu = screen.getByRole('button', { name: 'Aktionen für Umfragen' });
    act(() => menu.focus());
    await user.keyboard('{Enter}');
    await screen.findByRole('menuitem', { name: 'Farbe ändern' });
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Farbe ändern' });
    expect(radio(dialog, 'Automatisch')).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(radio(dialog, 'Rot')).toBeChecked();
    expect(colorOf('Umfragen')).toBe('red');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(menu).toHaveFocus());
  });

  it('has no accessibility violations', async () => {
    const { user, container } = await mount();
    await screen.findByTitle('Kreistag');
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
    expect(colorOf('Umfragen')).toBe('purple');

    const dialog = await openColors(first.user, 'Umfragen');
    await first.user.click(radio(dialog, 'Pink'));
    await first.user.keyboard('{Escape}');
    expect(colorOf('Umfragen')).toBe('pink');
    expect(paintOf('Klimarunde')).toBe('pink');
    first.unmount();

    await mount();
    expect(colorOf('Umfragen')).toBe('purple');
  });
});
