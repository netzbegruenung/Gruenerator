/** Reviewing an evaluation: names, changes, additions, and skipping all of it. */
import {
  applyReviewChange,
  MEETING_TASKS_MAX,
  type MeetingReviewChange,
  relabel,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { Toaster } from '@gruenerator/ui';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { act, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen } from '../../test-utils';

import MeetingPage from './MeetingPage';
import MeetingReviewPage from './MeetingReviewPage';
import { MEETING } from './testMeeting';

vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: (Component: unknown) => Component,
}));

const API = 'http://localhost/api/meetings';
let meeting: typeof MEETING;
let changes: MeetingReviewChange[];
let accepted: number;
let heard: string[];

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}
const path = () => screen.getByTestId('path').textContent;
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const box = (name: string | RegExp) => screen.findByRole('textbox', { name });

/** With a cache that survives the page, as in the app. */
function Cache({ client, children }: { client?: QueryClient; children: ReactNode }) {
  const own = useQueryClient();
  return <QueryClientProvider client={client ?? own}>{children}</QueryClientProvider>;
}

async function mount(queryClient?: QueryClient) {
  const view = renderWithProviders(
    <Cache client={queryClient}>
      <Toaster />
      <Path />
      <Routes>
        <Route path="/meetings/:slug/pruefen" element={<MeetingReviewPage />} />
        <Route path="/meetings/:slug" element={<MeetingPage />} />
        <Route path="*" element={null} />
      </Routes>
    </Cache>,
    { route: '/meetings/fraktionssitzung-abcd23/pruefen' }
  );
  await screen.findByRole('textbox', { name: 'Titel' });
  return view;
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'u1', is_admin: true, display_name: 'Moritz' } as never });
  meeting = structuredClone(MEETING);
  changes = [];
  accepted = 0;
  heard = [];
  URL.createObjectURL = vi.fn(() => 'blob:clip');
  URL.revokeObjectURL = vi.fn();
  HTMLElement.prototype.setPointerCapture = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  server.use(
    http.get(`${API}/abcd23`, () => HttpResponse.json(meeting)),
    http.get(`${API}/${MEETING.id}/audio`, ({ request }) => {
      heard.push(new URL(request.url).search);
      return HttpResponse.arrayBuffer(new ArrayBuffer(8), {
        headers: { 'Content-Type': 'audio/mpeg' },
      });
    }),
    http.patch(`${API}/${MEETING.id}`, async ({ request }) => {
      meeting.title = ((await request.json()) as { title: string }).title;
      return HttpResponse.json({ title: meeting.title });
    }),
    http.patch(`${API}/${MEETING.id}/review`, async ({ request }) => {
      const change = (await request.json()) as MeetingReviewChange;
      changes.push(change);
      const next = applyReviewChange(meeting, change, 'Moritz')!;
      meeting = { ...meeting, ...next, transcript: relabel(meeting.transcript, next.voices) };
      return HttpResponse.json(next);
    }),
    http.post(`${API}/${MEETING.id}/accept`, () => {
      accepted++;
      meeting.isReviewed = true;
      return HttpResponse.json({ success: true });
    })
  );
});

describe('reviewing', () => {
  it('reads like finished minutes, with nothing open', async () => {
    const { container } = await mount();
    expect(screen.getByRole('textbox', { name: 'Titel' })).toHaveValue('Fraktionssitzung');
    expect(screen.getByRole('textbox', { name: 'Zusammenfassung' })).toHaveValue(
      'Die Fraktion bringt den Antrag ein.'
    );
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(await button(/Unfallzahlen anfragen/)).toHaveAccessibleName(
      /Lena\s*, nicht sicher erkannt/
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('names a voice, at once everywhere', async () => {
    const { user } = await mount();
    await user.click(await button('Stimme 2 benennen'));
    const dialog = await screen.findByRole('dialog', { name: 'Wer ist das?' });
    expect(dialog).toHaveTextContent('Wir brauchen die Unfallzahlen.');
    expect(await axe(dialog)).toHaveNoViolations();
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Tarik{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await button('Tarik, Namen ändern')).toHaveFocus();
    expect(await button(/Haushalt aufbereiten/)).toHaveAccessibleName(/Tarik/);
    await waitFor(() =>
      expect(changes).toEqual([{ kind: 'voice', voice: 's2', name: 'Tarik', isMe: false }])
    );
  });

  it('knows which voice is mine', async () => {
    const { user } = await mount();
    await user.click(await button('Stimme 2 benennen'));
    await user.click(await button('Das bin ich'));
    expect(await button('Du, Namen ändern')).toBeInTheDocument();
    expect(await button(/Haushalt aufbereiten/)).toHaveAccessibleName(/Du/);
    await waitFor(() =>
      expect(changes).toEqual([{ kind: 'voice', voice: 's2', name: null, isMe: true }])
    );
  });

  it('closes the name with Escape and changes nothing', async () => {
    const { user } = await mount();
    await user.click(await button('Stimme 2 benennen'));
    await user.type(await box('Name'), 'Tar{Escape}');
    await waitFor(async () => expect(await button('Stimme 2 benennen')).toHaveFocus());
    expect(changes).toEqual([]);
  });

  it('plays the quote and the place of an entry', async () => {
    const { user } = await mount();
    await user.click(await button('Stimme 2 benennen'));
    await user.click(await button('Zitat anhören'));
    await waitFor(() => expect(heard).toEqual(['?from=65&to=70']));
    await user.keyboard('{Escape}');
    await user.click(await button(/Unfallzahlen anfragen/));
    await user.click(await button('1:05 anhören'));
    await waitFor(() => expect(heard).toHaveLength(2));
    expect(heard[1]).toMatch(/^\?from=6\d/);
  });

  it('has nothing to play once the sound is gone', async () => {
    meeting.hasAudio = false;
    const { user } = await mount();
    await user.click(await button('Stimme 2 benennen'));
    expect(screen.queryByRole('button', { name: 'Zitat anhören' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await button(/Unfallzahlen anfragen/));
    expect(screen.queryByRole('button', { name: /anhören/ })).not.toBeInTheDocument();
  });

  it('keeps one place open at a time', async () => {
    const { user } = await mount();
    await user.click(await button(/Unfallzahlen anfragen/));
    expect(await box('Aufgabe')).toHaveFocus();
    await user.click(await button(/Antrag auf Tempo 30/));
    expect(await box('Beschluss')).toHaveFocus();
    expect(screen.queryByRole('textbox', { name: 'Aufgabe' })).not.toBeInTheDocument();
    await user.click(await button('Stimme 2 benennen'));
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Beschluss' })).not.toBeInTheDocument()
    );
  });

  it('changes a task and confirms the person', async () => {
    const { user } = await mount();
    await user.click(await button(/Unfallzahlen anfragen/));
    await user.type(await box('Aufgabe'), ' bis Freitag');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Zuständig' }), 'Stimme 2');
    await user.click(await button('Fertig'));
    const row = await button(/Unfallzahlen anfragen bis Freitag/);
    expect(row).toHaveFocus();
    expect(row).toHaveAccessibleName(/Stimme 2$/);
    await waitFor(() =>
      expect(changes.at(-1)).toEqual({
        kind: 'task',
        id: MEETING.analysis.tasks[0].id,
        text: 'Unfallzahlen anfragen bis Freitag',
        voice: 's2',
        person: null,
        unsure: false,
      })
    );
  });

  it('saves while typing, still unconfirmed', async () => {
    const { user } = await mount();
    await user.click(await button(/Unfallzahlen anfragen/));
    await user.type(await box('Aufgabe'), '!');
    await waitFor(() =>
      expect(changes).toEqual([
        expect.objectContaining({ kind: 'task', text: 'Unfallzahlen anfragen!', unsure: true }),
      ])
    );
  });

  it('removes an entry', async () => {
    const { user } = await mount();
    await user.click(await button(/Antrag auf Tempo 30/));
    await user.click(await button('Entfernen'));
    expect(screen.queryByText(/Antrag auf Tempo 30/)).not.toBeInTheDocument();
    await waitFor(() => expect(changes).toEqual([expect.objectContaining({ text: '' })]));
    expect(await button('Beschluss ergänzen')).toHaveFocus();
  });

  it('adds an entry, without a place to listen to, and forgets an empty one', async () => {
    const { user } = await mount();
    await user.click(await button('Aufgabe ergänzen'));
    await user.click(await button('Fertig'));
    expect(screen.queryByRole('textbox', { name: 'Aufgabe' })).not.toBeInTheDocument();
    await user.click(await button('Aufgabe ergänzen'));
    await user.click(await button(/Antrag auf Tempo 30/));
    expect(screen.queryByRole('textbox', { name: 'Aufgabe' })).not.toBeInTheDocument();
    expect(changes).toEqual([]);

    await user.click(await button('Aufgabe ergänzen'));
    await user.type(await box('Aufgabe'), 'Saal buchen');
    expect(screen.queryByRole('button', { name: /anhören/ })).not.toBeInTheDocument();
    await user.click(await button('Fertig'));
    expect(await button(/Saal buchen/)).toBeInTheDocument();
    await waitFor(() => expect(changes.at(-1)).toMatchObject({ text: 'Saal buchen' }));
    expect(meeting.analysis.tasks).toHaveLength(MEETING.analysis.tasks.length + 1);
  });

  it('saves everything before „Übernehmen“ opens the meeting', async () => {
    const { user } = await mount();
    await user.type(await box('Titel'), ' 2');
    await user.type(await box('Zusammenfassung'), ' Und mehr.');
    await user.click(await button('Übernehmen'));
    await waitFor(() => expect(path()).toBe('/meetings/fraktionssitzung-2-abcd23'));
    expect(accepted).toBe(1);
    expect(meeting.title).toBe('Fraktionssitzung 2');
    expect(meeting.analysis.summary).toBe('Die Fraktion bringt den Antrag ein. Und mehr.');
    expect(meeting.voices[1].name).toBeNull();
  });

  it('says so when saving failed, keeps the text and does not accept', async () => {
    server.use(
      http.patch(`${API}/${MEETING.id}/review`, () =>
        HttpResponse.json({ error: 'Das ging nicht.' }, { status: 409 })
      )
    );
    const { user, unmount } = await mount();
    await user.type(await box('Zusammenfassung'), ' Mehr.');
    await user.click(await button('Übernehmen'));
    expect(await screen.findByText(/Nicht gespeichert/)).toBeInTheDocument();
    expect(await box('Zusammenfassung')).toHaveValue('Die Fraktion bringt den Antrag ein. Mehr.');
    expect(accepted).toBe(0);
    expect(path()).toMatch(/pruefen$/);
    // Leaving tries once more; not into the next test.
    unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  });

  it('saves the last words when somebody leaves right away', async () => {
    const { user } = await mount();
    await user.type(await box('Zusammenfassung'), '!');
    await user.click(screen.getByRole('link', { name: 'Zurück zu allen Meetings' }));
    await act(async () => {});
    await waitFor(() =>
      expect(changes).toEqual([{ kind: 'summary', text: 'Die Fraktion bringt den Antrag ein.!' }])
    );
  });

  it('is as it was left when it is opened again, before the server has answered', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { user, unmount } = await mount(queryClient);
    await user.type(await box('Titel'), ' 2');
    await user.click(await button('Stimme 2 benennen'));
    await user.type(await box('Name'), 'Tarik{Enter}');
    unmount();
    await waitFor(() => expect(changes).toHaveLength(1));
    server.use(http.get(`${API}/abcd23`, () => new Promise<never>(() => {})));
    await mount(queryClient);
    expect(await box('Titel')).toHaveValue('Fraktionssitzung 2');
    expect(await button('Tarik, Namen ändern')).toBeInTheDocument();
  });

  it('says so when the last words could not be saved after leaving, and tries again', async () => {
    let isDown = true;
    server.use(
      http.patch(`${API}/${MEETING.id}/review`, async ({ request }) => {
        if (isDown) return HttpResponse.json({ error: 'Gerade nicht.' }, { status: 503 });
        changes.push((await request.json()) as MeetingReviewChange);
        return HttpResponse.json({ voices: meeting.voices, analysis: meeting.analysis });
      })
    );
    const { user } = await mount();
    await user.type(await box('Zusammenfassung'), '!');
    await user.click(screen.getByRole('link', { name: 'Zurück zu allen Meetings' }));
    expect(await screen.findByText(/nicht gespeichert/)).toBeInTheDocument();
    isDown = false;
    await user.click(await button('Nochmal speichern'));
    await waitFor(() => expect(changes).toEqual([expect.objectContaining({ kind: 'summary' })]));
  });

  it('is no longer me once the voice gets another name', async () => {
    meeting.voices[1] = { id: 's2', name: 'Moritz', isMe: true };
    const { user } = await mount();
    await user.click(await button('Du, Namen ändern'));
    await user.clear(await box('Name'));
    await user.type(await box('Name'), 'Miriam{Enter}');
    expect(await button('Miriam, Namen ändern')).toBeInTheDocument();
    await waitFor(() => expect(changes.at(-1)).toMatchObject({ name: 'Miriam', isMe: false }));
  });

  it('takes the whole text back when a field is left empty', async () => {
    const { user } = await mount();
    const summary = await box('Zusammenfassung');
    await user.click(summary);
    await user.keyboard('{Backspace>40/}');
    expect(summary).toHaveValue('');
    await user.tab();
    expect(summary).toHaveValue('Die Fraktion bringt den Antrag ein.');
    await waitFor(() => expect(changes.at(-1)).toMatchObject({ text: summary.textContent }));
  });

  it('leaves the focus where somebody types', async () => {
    const { user } = await mount();
    await user.click(await button(/Unfallzahlen anfragen/));
    await user.click(await button('Fertig'));
    await user.click(await button('Aufgabe ergänzen'));
    await user.click(await box('Titel'));
    expect(await box('Titel')).toHaveFocus();
    // The confirmed person is saved before the next test starts.
    await waitFor(() => expect(changes).toHaveLength(1));
  });

  it('refuses more tasks than fit, and still saves the rest', async () => {
    const [first] = meeting.analysis.tasks;
    meeting.analysis.tasks = Array.from({ length: MEETING_TASKS_MAX }, (_, i) => ({
      ...first!,
      id: `ffffffff-ffff-4fff-8fff-${String(i).padStart(12, '0')}`,
    }));
    const { user } = await mount();
    await user.click(await button('Aufgabe ergänzen'));
    await user.type(await box('Aufgabe'), 'X');
    expect(await screen.findByText(/Mehr Einträge/)).toBeInTheDocument();
    await user.type(await box('Zusammenfassung'), '!');
    await waitFor(() => expect(changes).toEqual([expect.objectContaining({ kind: 'summary' })]));
  });
});

it('is only for the owner', async () => {
  meeting.isOwner = false;
  renderWithProviders(
    <>
      <Path />
      <Routes>
        <Route path="/meetings/:slug/pruefen" element={<MeetingReviewPage />} />
        <Route path="*" element={null} />
      </Routes>
    </>,
    { route: '/meetings/fraktionssitzung-abcd23/pruefen' }
  );
  await waitFor(() => expect(path()).toBe('/meetings/fraktionssitzung-abcd23'));
});
