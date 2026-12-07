import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders } from '../../test-utils';

import ParteitagPage from './ParteitagPage';

const BASE = 'http://localhost/api/parteitage';

const stats = {
  gesamt: { n: 2, topWoerter: [], anrede: [] },
  liste: { bloecke: [] },
  vergleichRaum: [],
  signaturRaum: {},
  methodik: [],
  grenzen: '',
} as never;

function speech(id: string, firstName: string, listPlace: number, extra = {}) {
  return {
    id,
    slug: `rede-${id}`,
    key: id,
    day: '2026-11-14',
    dayLabel: 'Samstag',
    listPlace,
    seatType: 'offen',
    firstName,
    lastName: 'Muster',
    kv: 'KV Essen',
    area: 'kreisfreie_stadt',
    contested: false,
    elected: true,
    electedPlace: null,
    posterSmallUrl: null,
    previewUrl: null,
    resultPercent: 91.2,
    deliveredBy: null,
    topic: 'Klima',
    durationS: 125,
    wordCount: 300,
    analysis: {
      anrede: null,
      schluss: [],
      nennungen: {},
      signatur: '',
      wpm: null,
      woerter: 300,
      vorgetragen: false,
    },
    reelUrl: `/api/parteitage/media/${id}.mp4`,
    posterUrl: `/api/parteitage/media/${id}.jpg`,
    ...extra,
  };
}

const detail = {
  id: 'c1',
  slug: 'essen-2026',
  title: 'LDK Essen 2026',
  shortTitle: 'Essen',
  organizer: 'Grüne NRW',
  startsOn: '2026-11-14',
  endsOn: '2026-11-15',
  location: 'Essen',
  locked: false,
  speechCount: 2,
  stats,
  sourceLinks: [],
  reportUrl: null,
  speeches: [speech('s1', 'Anna', 1), speech('s2', 'Ben', 2, { resultPercent: null })],
};

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

function renderPage(route = '/parteitage/essen-2026') {
  return renderWithProviders(
    <>
      <Routes>
        <Route path="/parteitage/:slug" element={<ParteitagPage />} />
        <Route path="/parteitage" element={<p>Parteitage-Liste</p>} />
      </Routes>
      <LocationProbe />
    </>,
    { route }
  );
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

function lockedHandlers(unlockStatus: number) {
  let unlocked = false;
  server.use(
    http.get(`${BASE}/essen-2026`, () =>
      unlocked
        ? HttpResponse.json(detail)
        : HttpResponse.json(
            { success: false, code: 'LOCKED', message: 'gesperrt' },
            { status: 403 }
          )
    ),
    http.post(`${BASE}/essen-2026/entsperren`, () => {
      if (unlockStatus === 200) {
        unlocked = true;
        return HttpResponse.json({ success: true });
      }
      return HttpResponse.json(
        { success: false, code: 'WRONG_PASSWORD', message: 'falsch' },
        { status: unlockStatus }
      );
    })
  );
}

describe('ParteitagPage', () => {
  it('shows unlock dialog when convention is locked', async () => {
    lockedHandlers(200);
    renderPage();
    expect(await screen.findByLabelText('Passwort')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entsperren' })).toBeInTheDocument();
  });

  it('wrong password shows error and stays locked', async () => {
    lockedHandlers(403);
    const { user } = renderPage();
    await user.type(await screen.findByLabelText('Passwort'), 'falsch');
    await user.click(screen.getByRole('button', { name: 'Entsperren' }));
    const field = screen.getByLabelText('Passwort');
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
    expect(field).toHaveAccessibleDescription('Das Passwort stimmt nicht.');
  });

  it('cancel on the unlock dialog goes to the list', async () => {
    lockedHandlers(200);
    const { user } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    expect(await screen.findByText('Parteitage-Liste')).toBeInTheDocument();
  });

  it('after unlock renders speech tiles', async () => {
    lockedHandlers(200);
    const { user } = renderPage();
    await user.type(await screen.findByLabelText('Passwort'), 'richtig');
    await user.click(screen.getByRole('button', { name: 'Entsperren' }));
    expect(await screen.findByText(/Anna Muster/)).toBeInTheDocument();
    expect(screen.getByText(/Ben Muster/)).toBeInTheDocument();
    expect(screen.queryByText(/91,2 %/)).not.toBeInTheDocument();
  });

  describe('unlocked', () => {
    function open() {
      server.use(
        http.get(`${BASE}/essen-2026`, () => HttpResponse.json(detail)),
        http.get(`${BASE}/reden/s1`, () =>
          HttpResponse.json({ ...detail.speeches[0], transcript: 'Liebe Freund*innen' })
        )
      );
      return renderPage();
    }

    it('detail offers both edit paths in one menu and a download', async () => {
      const { user } = open();
      await user.click(await screen.findByRole('button', { name: /Anna Muster/ }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('link', { name: 'Herunterladen' })).toHaveAttribute(
        'href',
        '/api/parteitage/media/s1.mp4?download=1'
      );
      expect(within(dialog).queryByRole('button', { name: /Nächste|Vorherige/ })).toBeNull();
      await user.click(within(dialog).getByRole('button', { name: 'Bearbeiten' }));
      expect(await screen.findByRole('menuitem', { name: 'Im Editor schneiden' })).toHaveAttribute(
        'href',
        '/studio/videoeditor?parteitagRede=s1'
      );
      expect(screen.getByRole('menuitem', { name: 'Nur untertiteln' })).toHaveAttribute(
        'href',
        '/studio/video?parteitagRede=s1'
      );
    });

    it('falls back to the plain transcript without word timestamps', async () => {
      const { user } = open();
      await user.click(await screen.findByRole('button', { name: /Anna Muster/ }));
      const dialog = await screen.findByRole('dialog');
      await waitFor(() =>
        expect(within(dialog).getByText('Liebe Freund*innen')).toBeInTheDocument()
      );
    });

    it('transcript follows the words: paragraphs, seeking and search', async () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockImplementation(() => Promise.resolve());
      const w = (word: string, start: number) => ({ word, start, end: start + 0.4 });
      server.use(
        http.get(`${BASE}/essen-2026`, () => HttpResponse.json(detail)),
        http.get(`${BASE}/reden/s1`, () =>
          HttpResponse.json({
            ...detail.speeches[0],
            transcript: 'egal',
            words: [w('Liebe', 0), w('Freunde.', 0.5), w('Wir', 5), w('kämpfen.', 5.5)],
          })
        )
      );
      const { user } = renderPage();
      await user.click(await screen.findByRole('button', { name: /Anna Muster/ }));
      const dialog = await screen.findByRole('dialog');
      const jump = await within(dialog).findByRole('button', { name: 'Ab 0:05 abspielen' });
      await user.click(jump);
      expect(dialog.querySelector('video')!.currentTime).toBe(5);
      expect(play).toHaveBeenCalled();
      await user.type(within(dialog).getByLabelText('Im Transkript suchen'), 'kämpf');
      expect(within(dialog).getByText('1 Satz gefunden')).toBeInTheDocument();
      expect(dialog.querySelector('mark')).toHaveTextContent('kämpf');
      play.mockRestore();
    });

    it('opens the editor where the video stands', async () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockImplementation(() => Promise.resolve());
      const w = (word: string, start: number) => ({ word, start, end: start + 0.4 });
      server.use(
        http.get(`${BASE}/essen-2026`, () => HttpResponse.json(detail)),
        http.get(`${BASE}/reden/s1`, () =>
          HttpResponse.json({
            ...detail.speeches[0],
            transcript: 'egal',
            words: [w('Liebe', 0), w('Freunde.', 0.5), w('Wir', 5), w('kämpfen.', 5.5)],
          })
        )
      );
      const { user } = renderPage();
      await user.click(await screen.findByRole('button', { name: /Anna Muster/ }));
      const dialog = await screen.findByRole('dialog');
      await user.click(await within(dialog).findByRole('button', { name: 'Ab 0:05 abspielen' }));
      await user.click(within(dialog).getByRole('button', { name: 'Bearbeiten' }));
      expect(await screen.findByRole('menuitem', { name: 'Im Editor schneiden' })).toHaveAttribute(
        'href',
        '/studio/videoeditor?parteitagRede=s1&ab=5'
      );
      expect(screen.getByRole('menuitem', { name: 'Nur untertiteln' })).toHaveAttribute(
        'href',
        '/studio/video?parteitagRede=s1'
      );
      play.mockRestore();
    });

    it('hero shows the date range, the report and source links', async () => {
      server.use(
        http.get(`${BASE}/essen-2026`, () =>
          HttpResponse.json({
            ...detail,
            reportUrl: '/api/parteitage/media/rep',
            sourceLinks: [{ label: 'Livestream Samstag', url: 'https://example.org/live' }],
          })
        )
      );
      const { user } = renderPage();
      expect(await screen.findByText(/14\.–15\. November 2026/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Bericht (PDF)' })).toHaveAttribute(
        'href',
        '/api/parteitage/media/rep?download=1'
      );
      await user.click(screen.getByRole('button', { name: 'Livestreams' }));
      const live = await screen.findByRole('menuitem', { name: 'Livestream Samstag' });
      expect(live).toHaveAttribute('href', 'https://example.org/live');
      expect(live).toHaveAttribute('target', '_blank');
      expect(live).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('search matches the Kreisverband as well as the name', async () => {
      server.use(
        http.get(`${BASE}/essen-2026`, () =>
          HttpResponse.json({
            ...detail,
            speeches: [
              speech('s1', 'Anna', 1, { kv: 'KV Bielefeld' }),
              speech('s2', 'Ben', 2, { kv: 'KV Köln' }),
            ],
          })
        )
      );
      const { user } = renderPage();
      await screen.findByText(/Anna Muster/);
      await user.type(screen.getByRole('searchbox', { name: 'Reden durchsuchen' }), 'bielefeld');
      expect(screen.getByText(/Anna Muster/)).toBeInTheDocument();
      expect(screen.queryByText(/Ben Muster/)).not.toBeInTheDocument();
      expect(screen.getByText('1 Rede')).toBeInTheDocument();
    });

    it('tiles show the place someone was elected to, never results or contests', async () => {
      server.use(
        http.get(`${BASE}/essen-2026`, () =>
          HttpResponse.json({
            ...detail,
            speeches: [
              speech('s1', 'Anna', 1),
              speech('s2', 'Ben', 2, {
                elected: false,
                electedPlace: 6,
                contested: true,
                resultPercent: 40,
              }),
              speech('s3', 'Cem', 2, { elected: false, contested: true, resultPercent: 30 }),
            ],
          })
        )
      );
      renderPage();
      expect(await screen.findByRole('button', { name: /Platz\s*6.*Ben Muster/ })).toBeVisible();
      expect(screen.getByRole('button', { name: /^Cem Muster/ })).toBeVisible();
      expect(screen.getByText('Plätze 1 bis 6, 3 Reden')).toBeInTheDocument();
      expect(screen.queryByText('Kampfkandidatur')).not.toBeInTheDocument();
      expect(screen.queryByText(/%/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /In Editor laden/ })).not.toBeInTheDocument();
    });

    it('opening a speech puts its slug in the url and closing removes it', async () => {
      const { user } = open();
      await user.click(await screen.findByRole('button', { name: /Anna Muster/ }));
      await screen.findByRole('dialog');
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/parteitage/essen-2026?rede=rede-s1'
      );
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/parteitage\/essen-2026$/);
    });

    it('a shared link opens the speech and closing stays on the page', async () => {
      server.use(http.get(`${BASE}/essen-2026`, () => HttpResponse.json(detail)));
      const { user } = renderPage('/parteitage/essen-2026?rede=rede-s2');
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByRole('heading', { name: 'Ben Muster' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/parteitage\/essen-2026$/);
    });

    it('an unknown rede param is dropped', async () => {
      server.use(http.get(`${BASE}/essen-2026`, () => HttpResponse.json(detail)));
      renderPage('/parteitage/essen-2026?rede=gibt-es-nicht');
      await screen.findByText(/Anna Muster/);
      await waitFor(() =>
        expect(screen.getByTestId('location')).toHaveTextContent(/^\/parteitage\/essen-2026$/)
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('day buttons jump instead of filtering', async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      server.use(
        http.get(`${BASE}/essen-2026`, () =>
          HttpResponse.json({
            ...detail,
            speeches: [
              speech('s1', 'Anna', 1),
              speech('s2', 'Ben', 2, { day: '2026-11-15', dayLabel: 'Sonntag' }),
            ],
          })
        )
      );
      const { user } = renderPage();
      await screen.findByText(/Anna Muster/);
      const sonntag = screen.getByRole('button', { name: 'Sonntag' });
      expect(sonntag).not.toHaveAttribute('aria-pressed');
      await user.click(sonntag);
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toHaveAttribute('id', 'parteitag-tag-2026-11-15');
      expect(screen.getByText(/Anna Muster/)).toBeInTheDocument();
      expect(screen.getByText(/Ben Muster/)).toBeInTheDocument();
      await user.type(screen.getByLabelText('Reden durchsuchen'), 'Ben');
      const nav = screen.getByRole('navigation', { name: 'Zu einem Tag springen' });
      expect(within(nav).queryByRole('button', { name: 'Samstag' })).toBeNull();
      expect(within(nav).getByRole('button', { name: 'Sonntag' })).toBeInTheDocument();
    });

    it('uses the small poster and the preview reel when present', async () => {
      const withVariants = speech('s1', 'Anna', 1, {
        posterSmallUrl: '/api/parteitage/media/ps1',
        previewUrl: '/api/parteitage/media/pv1',
      });
      server.use(
        http.get(`${BASE}/essen-2026`, () =>
          HttpResponse.json({ ...detail, speeches: [withVariants, speech('s2', 'Ben', 2)] })
        ),
        http.get(`${BASE}/reden/s1`, () =>
          HttpResponse.json({ ...withVariants, transcript: 'x', words: [] })
        )
      );
      const { user } = renderPage();
      const anna = await screen.findByRole('button', { name: /Anna Muster/ });
      expect(anna.querySelector('img')).toHaveAttribute('src', '/api/parteitage/media/ps1');
      expect(
        screen.getByRole('button', { name: /Ben Muster/ }).querySelector('img')
      ).toHaveAttribute('src', '/api/parteitage/media/s2.jpg');
      await user.click(anna);
      const dialog = await screen.findByRole('dialog');
      expect(dialog.querySelector('video')).toHaveAttribute('src', '/api/parteitage/media/pv1');
      expect(within(dialog).getByRole('link', { name: 'Herunterladen' })).toHaveAttribute(
        'href',
        '/api/parteitage/media/s1.mp4?download=1'
      );
    });

    it('video carries a German captions track', async () => {
      const { user } = open();
      await user.click(await screen.findByRole('button', { name: /Anna Muster/ }));
      const dialog = await screen.findByRole('dialog');
      const track = dialog.querySelector('video track');
      expect(track).toHaveAttribute('kind', 'captions');
      expect(track).toHaveAttribute('srclang', 'de');
      expect(track).toHaveAttribute('src', '/api/parteitage/reden/s1/untertitel.vtt');
    });

    it('axe has no violations on the grid', async () => {
      const { container } = open();
      await screen.findByText(/Anna Muster/);
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  it('axe has no violations on the unlock dialog', async () => {
    lockedHandlers(200);
    const { container } = renderPage();
    await screen.findByLabelText('Passwort');
    expect(await axe(container)).toHaveNoViolations();
  });
});
