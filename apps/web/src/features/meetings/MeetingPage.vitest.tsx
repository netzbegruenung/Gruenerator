import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { emptyReisekostenState } from '@gruenerator/shared/reisekosten';
import { ConfirmDialogProvider, Toaster } from '@gruenerator/ui';
import { act, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../test-utils';
import ReisekostenListPage from '../reisekosten/ReisekostenListPage';

// The page loads the chat lazily, and that import can take many seconds on a cold
// or busy machine. Loaded here, it counts against no `findBy*` or test timeout.
import './components/MeetingChat';
import MeetingPage from './MeetingPage';
import MeetingsPage from './MeetingsPage';
import { MEETING } from './testMeeting';

vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('../../utils/downloadFile', () => ({ downloadBlob }));

const API = 'http://localhost/api/meetings';
const ID = MEETING.id;
const BOARD = '22222222-2222-4222-8222-222222222222';
const GONE = 'Dieses Meeting gibt es nicht mehr oder es wird nicht mehr mit dir geteilt.';

const POLLS = 'http://localhost/api/schedule-polls';
const POLL_ROW = {
  id: 'p1',
  shareToken: 'f'.repeat(32),
  title: 'Klausur',
  status: 'open',
  closesOn: null,
  isOwner: true,
  ownerName: 'Mira',
  answerCount: 1,
  optionCount: 1,
  createdAt: '2026-12-10T09:00:00.000Z',
  firstDay: '2099-01-10',
  lastDay: '2099-01-10',
  chosen: null,
};

const CLAIMS = 'http://localhost/api/reisekosten/abrechnungen';
const EMPTY_CLAIM = emptyReisekostenState();
const CLAIM = {
  id: '33333333-3333-4333-8333-333333333333',
  slug: 'ldk-bielefeld-abc123',
  titel: 'LDK Bielefeld',
  status: 'entwurf',
  state: {
    ...EMPTY_CLAIM,
    stammdaten: { name: 'Mira', email: 'mira@example.org' },
    reise: { ...EMPTY_CLAIM.reise, anlass: 'LDK Bielefeld', reisebeginn: '2026-12-05T08:00' },
    fahrt: { ...EMPTY_CLAIM.fahrt, bahn: 40 },
  },
  belege: [],
  createdAt: '2026-12-08T09:00:00.000Z',
  updatedAt: '2026-12-08T09:00:00.000Z',
};

let meeting: typeof MEETING;
let exports: Record<string, unknown>[];

function Path() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}

async function mount(route = '/meetings/fraktionssitzung-abcd23') {
  const view = renderWithProviders(
    <ConfirmDialogProvider>
      <Toaster />
      <Path />
      <Routes>
        <Route path="/meetings" element={<MeetingsPage />} />
        <Route path="/meetings/aufnahmen" element={<MeetingsPage />} />
        <Route path="/meetings/reisekosten" element={<MeetingsPage />} />
        <Route path="/reisekosten" element={<ReisekostenListPage />} />
        <Route path="/meetings/:slug" element={<MeetingPage />} />
        <Route path="*" element={null} />
      </Routes>
    </ConfirmDialogProvider>,
    { route }
  );
  await act(async () => {});
  return view;
}
const region = (name: string) => screen.findByRole('region', { name });
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const item = (name: string | RegExp) => screen.findByRole('menuitem', { name });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'u1', is_admin: true } as never });
  meeting = structuredClone(MEETING);
  exports = [];
  downloadBlob.mockReset();
  server.use(
    http.get(POLLS, () => HttpResponse.json({ polls: [] })),
    http.get(CLAIMS, () => HttpResponse.json({ abrechnungen: [] })),
    http.get(`${API}/abcd23`, () => HttpResponse.json(meeting)),
    http.get(`${API}/${ID}/boards`, () =>
      HttpResponse.json({ boards: [{ id: BOARD, title: 'Fraktion' }] })
    ),
    http.post(`${API}/${ID}/exports`, async ({ request }) => {
      exports.push((await request.json()) as Record<string, unknown>);
      meeting.lastExport = { boardId: BOARD, boardTitle: 'Fraktion' };
      return HttpResponse.json(meeting.lastExport);
    })
  );
});

describe('the list', () => {
  const list = (over: Record<string, unknown>[]) =>
    server.use(
      http.get(API, ({ request }) => {
        const term = new URL(request.url).searchParams.get('suche');
        return HttpResponse.json({
          meetings: term === 'nichts' ? [] : over.map((row) => ({ ...MEETING, ...row })),
        });
      })
    );

  it('opens a finished meeting, and the evaluation of one that is being created', async () => {
    list([
      {},
      { id: 'b', slugSuffix: 'b', title: 'AG Mobilität', status: 'analyzing', recordingId: 'r2' },
    ]);
    const { container } = await mount('/meetings/aufnahmen');
    expect(await screen.findByRole('link', { name: /Fraktionssitzung/ })).toHaveAttribute(
      'href',
      '/meetings/fraktionssitzung-abcd23'
    );
    expect(screen.getByText('Noch nicht geprüft')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /AG Mobilität.*Wird erstellt/ })).toHaveAttribute(
      'href',
      '/meetings/auswertung/r2'
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows when it was, and no mark once reviewed or for those it is shared with', async () => {
    list([{ isReviewed: true }, { id: 'b', slugSuffix: 'b', title: 'AG', isOwner: false }]);
    await mount('/meetings/aufnahmen');
    expect(await screen.findAllByText(/22\. Dez\..*, \d\d:\d\d Uhr/)).toHaveLength(2);
    expect(screen.queryByText('Noch nicht geprüft')).not.toBeInTheDocument();
  });

  it.each([
    { is_admin: true, path: '/meetings/reisekosten' },
    { is_admin: false, path: '/reisekosten' },
  ])('leads from /reisekosten to $path (admin: $is_admin)', async ({ is_admin, path }) => {
    useAuthStore.setState({ user: { id: 'u1', is_admin } as never });
    server.use(http.get(CLAIMS, () => HttpResponse.json({ abrechnungen: [CLAIM] })));
    await mount('/reisekosten');
    expect(await screen.findByRole('link', { name: /LDK Bielefeld/ })).toBeInTheDocument();
    expect(screen.getByTestId('path')).toHaveTextContent(path);
  });

  it('mixes all three under „Zuletzt“, the newest first', async () => {
    list([{}, { id: 'b', slugSuffix: 'b', title: 'AG', startedAt: '2026-12-01T18:00:00.000Z' }]);
    server.use(http.get(POLLS, () => HttpResponse.json({ polls: [POLL_ROW] })));
    server.use(http.get(CLAIMS, () => HttpResponse.json({ abrechnungen: [CLAIM] })));
    const { user } = await mount('/meetings');
    await screen.findByRole('link', { name: new RegExp(`Klausur.*${SCHEDULE_POLL_COPY.name}`) });
    await screen.findByText(/^Reisekosten · /);
    const titles = () =>
      within(screen.getByRole('list'))
        .getAllByRole('link')
        .map((link) => link.textContent);
    expect(titles()).toEqual([
      expect.stringMatching(/^Fraktionssitzung.*Aufnahme/),
      expect.stringMatching(/^Klausur/),
      expect.stringMatching(/^LDK Bielefeld/),
      expect.stringMatching(/^AG/),
    ]);
    await user.type(screen.getByRole('searchbox'), 'nichts');
    expect(await screen.findByText(/Nichts gefunden/)).toBeInTheDocument();
  });

  it('names both years of a poll that runs over New Year', async () => {
    const year = new Date().getFullYear();
    const days = { firstDay: `${year - 1}-12-29`, lastDay: `${year}-01-03` };
    server.use(http.get(POLLS, () => HttpResponse.json({ polls: [{ ...POLL_ROW, ...days }] })));
    await mount('/meetings');
    const row = await screen.findByRole('link', { name: /Klausur/ });
    expect(row).toHaveTextContent(new RegExp(`${year - 1}.*${year}`));
  });

  it('still shows one half when the other could not be loaded', async () => {
    list([{}]);
    server.use(http.get(POLLS, () => HttpResponse.json({}, { status: 500 })));
    await mount('/meetings');
    expect(await screen.findByRole('link', { name: /Fraktionssitzung/ })).toBeInTheDocument();
    expect(await button('Nochmal versuchen')).toBeInTheDocument();
  });

  it('searches on the server and says when nothing is found', async () => {
    list([{}]);
    const { user } = await mount('/meetings/aufnahmen');
    await screen.findByRole('link', { name: /Fraktionssitzung/ });
    await user.type(screen.getByRole('searchbox', { name: 'Termine durchsuchen' }), 'nichts');
    expect(await screen.findByText(/Nichts gefunden/)).toBeInTheDocument();
  });

  it('asks again only while something is being created', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let requests = 0;
      let status = 'analyzing';
      server.use(
        http.get(API, () => {
          requests += 1;
          return HttpResponse.json({ meetings: [{ ...MEETING, status }] });
        })
      );
      await mount('/meetings/aufnahmen');
      await screen.findByText(/Wird erstellt/);
      status = 'ready';
      await act(() => vi.advanceTimersByTimeAsync(5500));
      await screen.findByRole('link', { name: /Fraktionssitzung/ });
      const before = requests;
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(requests).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('repeats a failed analysis without the file, and only for the owner', async () => {
    const retried = vi.fn();
    server.use(
      http.post(`${API}/${ID}/retry`, () => {
        retried();
        return HttpResponse.json({ id: ID }, { status: 202 });
      })
    );
    const failed = { status: 'failed', errorStep: 'analysis', error: 'Das ging schief.' };
    list([failed, { ...failed, id: 'c', slugSuffix: 'c', isOwner: false }]);
    const { user } = await mount('/meetings/aufnahmen');
    const rows = await screen.findAllByRole('button', { name: /Hat nicht geklappt/ });
    expect(rows).toHaveLength(2);
    expect(screen.queryByText('Das ging schief.')).not.toBeInTheDocument();
    for (const row of rows) await user.click(row);
    expect(screen.getAllByText('Das ging schief.')).toHaveLength(2);
    await user.click(await button('Nochmal versuchen'));
    await waitFor(() => expect(retried).toHaveBeenCalledTimes(1));
  });

  it('does not look empty when it could not be loaded', async () => {
    server.use(http.get(API, () => HttpResponse.json({}, { status: 500 })));
    await mount('/meetings/aufnahmen');
    expect(await button('Nochmal versuchen')).toBeInTheDocument();
    expect(screen.queryByText(/Noch (keine|nichts)/)).not.toBeInTheDocument();
  });

  it('lists the claims on their own tab, and moves one to the trash', async () => {
    let claims = [CLAIM];
    server.use(
      http.get(CLAIMS, () => HttpResponse.json({ abrechnungen: claims })),
      http.delete(`${CLAIMS}/${CLAIM.id}`, () => {
        claims = [];
        return HttpResponse.json({ success: true });
      })
    );
    const { container, user } = await mount('/meetings/reisekosten');
    expect(await screen.findByRole('link', { name: /LDK Bielefeld/ })).toHaveAttribute(
      'href',
      '/reisekosten/ldk-bielefeld-abc123'
    );
    expect(screen.getByText(/5\.12\.2026 · .*€ · Entwurf/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Reisekosten\s*Testphase$/ })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(await axe(container)).toHaveNoViolations();
    await user.click(await button(/Aktionen|Optionen|Mehr/));
    await user.click(await item(/Löschen|Papierkorb/));
    expect(await screen.findByText(/Noch keine Abrechnungen/)).toBeInTheDocument();
  });
});

describe('the meeting page', () => {
  it('shows everything and nothing to edit', async () => {
    const { container } = await mount();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Fraktionssitzung');
    expect(await region('Zusammenfassung')).toHaveTextContent('Die Fraktion bringt');
    expect(await region('Beschlüsse')).toHaveTextContent('Antrag auf Tempo 30');
    expect(await region('Transkript')).toHaveTextContent('1:05Stimme 2');
    const tasks = await region('Aufgaben');
    expect(within(tasks).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says that nobody has reviewed it, before sharing and exporting too, and blocks nothing', async () => {
    const { user } = await mount();
    await region('Zusammenfassung');
    expect(screen.getByText('Noch nicht geprüft')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Prüfen' })).toHaveAttribute(
      'href',
      '/meetings/fraktionssitzung-abcd23/pruefen'
    );
    expect(
      within(await region('Aufgaben')).getByText(', nicht sicher erkannt')
    ).toBeInTheDocument();
    server.use(
      http.get(`${API}/${ID}/shares`, () =>
        HttpResponse.json({ people: [], projects: [], candidates: { people: [], projects: [] } })
      )
    );
    await user.click(await button('Teilen'));
    const share = await screen.findByRole('dialog', { name: 'Meeting teilen' });
    expect(share).toHaveTextContent(/Noch nicht geprüft/);
    await user.keyboard('{Escape}');
    await user.click(await button('Aufgaben: Mehr'));
    await user.click(await item('3 Aufgaben in Board exportieren'));
    const dialog = await screen.findByRole('dialog', { name: '3 Aufgaben exportieren' });
    expect(dialog).toHaveTextContent(/Noch nicht geprüft/);
    expect(await within(dialog).findByRole('button', { name: 'Fraktion' })).toBeEnabled();
  });

  it('can be corrected later as well', async () => {
    meeting.isReviewed = true;
    const { user } = await mount();
    await region('Zusammenfassung');
    expect(screen.queryByText('Noch nicht geprüft')).not.toBeInTheDocument();
    await user.click(await button('Mehr'));
    await user.click(await item('Auswertung bearbeiten'));
    await waitFor(() =>
      expect(screen.getByTestId('path')).toHaveTextContent(
        '/meetings/fraktionssitzung-abcd23/pruefen'
      )
    );
  });

  it('calls the owner „Du“', async () => {
    meeting.voices[1] = { id: 's2', name: 'Moritz', isMe: true };
    await mount();
    expect(await region('Aufgaben')).toHaveTextContent('Haushalt aufbereitenDu');
    expect(await region('Transkript')).toHaveTextContent('1:05Du');
  });

  it('says so when there are no tasks and no decisions', async () => {
    meeting.analysis = { ...meeting.analysis, tasks: [], decisions: [] };
    await mount();
    expect(await screen.findByText('Keine Aufgaben erkannt.')).toBeInTheDocument();
    expect(screen.getByText('Keine Beschlüsse erkannt.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aufgaben: Mehr' })).not.toBeInTheDocument();
  });

  it('leads from a hit to its place in the transcript', async () => {
    const { user, container } = await mount();
    const search = await screen.findByRole('searchbox', { name: 'Im Meeting suchen' });
    await user.type(search, 'unfallzahlen');
    expect(await screen.findByText('2 Treffer')).toBeInTheDocument();
    expect(screen.getAllByText('Unfallzahlen', { selector: 'mark' })).toHaveLength(2);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(await button(/Transkript · Stimme 2/));
    expect(search).toHaveValue('');
    await waitFor(() => expect(document.activeElement).toHaveTextContent('Wir brauchen die'));
    await user.type(search, 'gibtesnicht');
    expect(await screen.findByText('Nichts gefunden')).toBeInTheDocument();
    await user.click(await button('Suche leeren'));
    expect(await region('Zusammenfassung')).toBeInTheDocument();
  });

  it('gives readers the PDF, but no sharing and nothing to change', async () => {
    meeting.isOwner = false;
    await mount();
    await region('Zusammenfassung');
    expect(screen.queryByRole('button', { name: 'Teilen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mehr' })).not.toBeInTheDocument();
    expect(await button('Als PDF herunterladen')).toBeInTheDocument();
    expect(await button('Aufgaben: Mehr')).toBeInTheDocument();
    expect(await button('Protokoll erstellen')).toBeInTheDocument();
  });

  it('downloads the results as a PDF', async () => {
    server.use(
      http.get(`${API}/${ID}/pdf`, () =>
        HttpResponse.arrayBuffer(new TextEncoder().encode('%PDF').buffer, {
          headers: { 'Content-Type': 'application/pdf' },
        })
      )
    );
    const { user } = await mount();
    await user.click(await button('Als PDF herunterladen'));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'fraktionssitzung.pdf');
  });

  it('says so when the PDF fails', async () => {
    server.use(http.get(`${API}/${ID}/pdf`, () => HttpResponse.json({}, { status: 500 })));
    const { user } = await mount();
    await user.click(await button('Als PDF herunterladen'));
    expect(await screen.findByText(/PDF konnte nicht erstellt werden/)).toBeInTheDocument();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('says so when it is gone', async () => {
    server.use(
      http.get(`${API}/abcd23`, () => HttpResponse.json({ error: GONE }, { status: 404 }))
    );
    await mount();
    expect(await screen.findByText(GONE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zu den Terminen' })).toHaveAttribute(
      'href',
      '/meetings'
    );
  });

  it('renames', async () => {
    server.use(
      http.patch(`${API}/${ID}`, async ({ request }) => {
        meeting.title = ((await request.json()) as { title: string }).title;
        return HttpResponse.json({ title: meeting.title });
      })
    );
    const { user } = await mount();
    await user.click(await button('Mehr'));
    await user.click(await item('Umbenennen'));
    const name = await screen.findByRole('textbox', { name: 'Name' });
    expect(name).toHaveValue('Fraktionssitzung');
    // Typing right away replaces the old name.
    expect(name).toHaveFocus();
    await user.keyboard('Haushaltsrunde{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Haushaltsrunde')
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(async () => expect(await button('Mehr')).toHaveFocus());
  });

  it('asks before it goes to the Papierkorb, then shows the list', async () => {
    const removed = vi.fn();
    server.use(
      http.get(API, () => HttpResponse.json({ meetings: [] })),
      http.delete(`${API}/${ID}`, () => {
        removed();
        return HttpResponse.json({ success: true });
      })
    );
    const { user } = await mount();
    await user.click(await button('Mehr'));
    await user.click(await item('Löschen'));
    const dialog = await screen.findByRole('alertdialog');
    expect(removed).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(/^\/meetings$/));
    expect(removed).toHaveBeenCalledTimes(1);
  });
});

describe('exporting tasks', () => {
  const open = async () => {
    const { user } = await mount();
    await user.click(await button('Aufgaben: Mehr'));
    await user.click(await item('3 Aufgaben in Board exportieren'));
    return user;
  };

  it('names one task as one', async () => {
    meeting.analysis.tasks = meeting.analysis.tasks.slice(0, 1);
    const { user } = await mount();
    await user.click(await button('Aufgaben: Mehr'));
    expect(await item('1 Aufgabe in Board exportieren')).toBeInTheDocument();
  });

  it('writes to the chosen board and still says so after a reload', async () => {
    const user = await open();
    await user.click(await button('Fraktion'));
    expect(await screen.findByText('Exportiert nach „Fraktion“')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Öffnen/ })).toHaveAttribute(
      'href',
      `/boards/${BOARD}`
    );
    expect(exports).toEqual([
      {
        exportId: expect.any(String) as string,
        target: { kind: 'board', boardId: BOARD },
        confirmed: false,
      },
    ]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before it exports a second time', async () => {
    server.use(
      http.post(`${API}/${ID}/exports`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        exports.push(body);
        return body.confirmed
          ? HttpResponse.json({ boardId: BOARD, boardTitle: 'Fraktion' })
          : HttpResponse.json({ error: 'Schon da.', boardTitle: 'Fraktion' }, { status: 409 });
      })
    );
    const user = await open();
    await user.click(await button('Neues Board'));
    expect(
      await screen.findByText(/schon nach „Fraktion“ exportiert\. Trotzdem noch einmal/)
    ).toBeInTheDocument();
    await user.click(await button('Abbrechen'));
    expect(exports).toHaveLength(1);
    await user.click(await button('Neues Board'));
    await user.click(await button('Exportieren'));
    await waitFor(() => expect(exports).toHaveLength(3));
    expect(exports[2]).toEqual({ ...exports[1], confirmed: true });
    expect(exports[1].exportId).not.toBe(exports[0].exportId);
  });

  it('repeats a failed export under the same id', async () => {
    let isDown = true;
    server.use(
      http.post(`${API}/${ID}/exports`, async ({ request }) => {
        exports.push((await request.json()) as Record<string, unknown>);
        return isDown
          ? HttpResponse.json({ error: 'Das Board antwortet nicht.' }, { status: 502 })
          : HttpResponse.json({ boardId: BOARD, boardTitle: 'Fraktion' });
      })
    );
    const user = await open();
    await user.click(await button('Fraktion'));
    expect(await screen.findByText('Das Board antwortet nicht.')).toBeInTheDocument();
    isDown = false;
    await user.click(await button('Nochmal versuchen'));
    await waitFor(() => expect(exports).toHaveLength(2));
    expect(exports[1]).toEqual(exports[0]);
  });

  it('copies the tasks as a list', async () => {
    const { user } = await mount();
    await user.click(await button('Aufgaben: Mehr'));
    await user.click(await item('Als Liste kopieren'));
    expect(await navigator.clipboard.readText()).toBe(
      '- Lena: Unfallzahlen anfragen\n- Stimme 2: Haushalt aufbereiten\n- Raum buchen'
    );
  });
});

it('creates the chosen kind of minutes and opens them', async () => {
  const kinds: unknown[] = [];
  server.use(
    http.post(`${API}/${ID}/protokoll`, async ({ request }) => {
      kinds.push(await request.json());
      return HttpResponse.json({ documentId: 'doc-1' });
    })
  );
  const { user } = await mount();
  await user.click(await button('Protokoll erstellen'));
  await user.click(await item('Ergebnisprotokoll'));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/office/doc-1'));
  expect(kinds).toEqual([{ protokollTyp: 'Ergebnisprotokoll' }]);
});

it('shares with projects and people, and takes it back', async () => {
  const project = { groupId: BOARD, name: 'Fraktion Musterstadt' };
  const person = { userId: ID, displayName: 'Tarik Yilmaz' };
  const shares = {
    people: [person],
    projects: [] as (typeof project)[],
    candidates: { people: [], projects: [project] },
  };
  const removed: string[] = [];
  server.use(
    http.get(`${API}/${ID}/shares`, () => HttpResponse.json(shares)),
    http.post(`${API}/${ID}/shares`, async ({ request }) => {
      expect(await request.json()).toEqual({ kind: 'project', targetId: BOARD });
      shares.projects = [project];
      shares.candidates.projects = [];
      return HttpResponse.json({ success: true });
    }),
    http.delete(`${API}/${ID}/shares/:kind/:target`, ({ params }) => {
      removed.push(`${String(params.kind)}/${String(params.target)}`);
      shares.people = [];
      return HttpResponse.json({ success: true });
    })
  );
  const { user, baseElement } = await mount();
  await user.click(await button('Teilen'));
  expect(await screen.findByText(/sehen nur Admins geteilte Meetings/)).toBeInTheDocument();
  await user.selectOptions(
    await screen.findByRole('combobox', { name: 'Projekt wählen' }),
    'Fraktion Musterstadt'
  );
  expect(await axe(baseElement)).toHaveNoViolations();
  const projects = screen.getByRole('region', { name: 'Projekte' });
  await user.click(within(projects).getByRole('button', { name: 'Teilen' }));
  expect(
    await screen.findByRole('button', { name: 'Fraktion Musterstadt entfernen' })
  ).toBeInTheDocument();
  await user.click(await button('Tarik Yilmaz entfernen'));
  await waitFor(() => expect(removed).toEqual([`person/${ID}`]));
});

describe('the chat', () => {
  const sse = (events: [string, unknown][]) =>
    new HttpResponse(
      events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join(''),
      { headers: { 'Content-Type': 'text/event-stream' } }
    );

  it('asks this meeting and shows the stored conversation again', async () => {
    const messages: { id: string; role: string; content: string }[] = [];
    const asked: unknown[] = [];
    server.use(
      http.get(`${API}/${ID}/chat`, () => HttpResponse.json({ messages })),
      http.post(`*/api/meetings/${ID}/chat/stream`, async ({ request }) => {
        const { messages: sent } = (await request.json()) as { messages: { content: string }[] };
        const question = sent.at(-1)!.content;
        asked.push(question);
        messages.push(
          { id: '1', role: 'user', content: question },
          { id: '2', role: 'assistant', content: 'Tempo 30.' }
        );
        return sse([
          ['response_start', {}],
          ['text_delta', { text: 'Tempo 30.' }],
          ['completion', { answer: 'Tempo 30.', citations: [] }],
        ]);
      })
    );
    const { user, unmount } = await mount();
    await user.click(await button('Chat'));
    await user.click(await button('Was wurde beschlossen?'));
    expect(await screen.findByText('Tempo 30.')).toBeInTheDocument();
    expect(asked).toEqual(['Was wurde beschlossen?']);

    await user.keyboard('{Escape}');
    expect(screen.getByText('Tempo 30.')).not.toBeVisible();
    expect(await button('Chat')).toHaveFocus();

    unmount();
    const again = await mount();
    await again.user.click(await button('Chat'));
    expect(await screen.findByText('Tempo 30.')).toBeInTheDocument();
  });

  it('does not look empty when the conversation could not be loaded', async () => {
    let isDown = true;
    server.use(
      http.get(`${API}/${ID}/chat`, () =>
        isDown
          ? HttpResponse.json({ error: 'x' }, { status: 500 })
          : HttpResponse.json({ messages: [] })
      )
    );
    const { user } = await mount();
    await user.click(await button('Chat'));
    expect(await screen.findByText(/Verlauf konnte nicht geladen werden/)).toBeInTheDocument();
    expect(screen.queryByText('Was wurde beschlossen?')).not.toBeInTheDocument();
    isDown = false;
    await user.click(await button('Nochmal versuchen'));
    expect(await button('Was sind meine Aufgaben?')).toBeInTheDocument();
  });
});
