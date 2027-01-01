import {
  type CanvasContentItem,
  type MediathekItem,
  type VideoContentItem,
} from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { type MediaItem } from '@gruenerator/shared/media-library';
import { Announcer } from '@gruenerator/ui';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { server } from '../../test/msw-server';
import { PRINT_VORLAGEN_FIXTURE } from '../../test/printVorlagenFixture';

import WorkplacePage from './WorkplacePage';

import { axe, renderWithProviders, userEvent } from '@/test-utils';

vi.mock('../../hooks/useAuth', () => {
  const auth = {
    user: { id: 'u', email: 'anna@example.org', display_name: 'Anna', locale: 'de-DE' },
    isAuthenticated: true,
    loading: false,
    error: null,
    logout: async () => {},
  };
  return { default: () => auth, useOptimizedAuth: () => auth };
});
// The editor's chat; no card opens it.
vi.mock('../sites/SitesChat', () => ({ SITES_ASSISTANT: null }));

// The real module pulls in the canvas editor and its renderer; the card only hands over.
const designActions = vi.hoisted(() => ({
  downloadDesign: vi.fn(async () => {}),
  copyDesignInSize: vi.fn(async () => ({ id: 'kopie' })),
  loadDesign: vi.fn(),
  openImageAsDesign: vi.fn(async () => ({ id: 'neu' })),
}));
vi.mock('../image-studio/designCardActions', () => designActions);

const API = 'http://localhost/api';

const mediaItem = (id: string, overrides: Partial<MediaItem> = {}): MediaItem => ({
  id,
  shareToken: `tok-${id}`,
  mediaType: 'image',
  title: `Bild ${id}`,
  thumbnailUrl: `/api/share/tok-${id}/preview`,
  fileSize: 2048,
  mimeType: 'image/png',
  altText: null,
  uploadSource: 'upload',
  originalFilename: `${id}.png`,
  downloadCount: 0,
  viewCount: 0,
  createdAt: new Date().toISOString(),
  ...overrides,
});

const reel = (id: string, title: string): VideoContentItem => ({
  kind: 'video',
  id,
  title,
  date: new Date().toISOString(),
  href: `/studio/video?project=${id}`,
  deleteEndpoint: `/api/subtitler/projects/${id}`,
  creatorName: null,
  accessType: 'owner',
  thumbnailUrl: null,
  duration: 12,
});

const canvas = (id: string, title: string, format: string | null = null): CanvasContentItem => ({
  kind: 'canvas',
  id,
  title,
  date: new Date().toISOString(),
  href: `/studio/canvas/${id}`,
  deleteEndpoint: `/api/canvas/${id}`,
  creatorName: null,
  accessType: 'owner',
  thumbnailUrl: null,
  format,
  pageCount: 1,
});

type VideoProjectItem = Extract<MediathekItem, { kind: 'videoProject' }>;

const videoProject = (id: string, title: string): VideoProjectItem => ({
  kind: 'videoProject',
  id,
  title,
  date: new Date().toISOString(),
  href: `/studio/videoeditor/schnitt-${id}`,
  deleteEndpoint: `/api/video-projects/${id}`,
  creatorName: null,
  accessType: 'owner',
  thumbnailUrl: null,
});

type OfficeEntryItem = Extract<MediathekItem, { kind: 'office' }>;

const officeDoc = (id: string, title: string): OfficeEntryItem => ({
  kind: 'office',
  id,
  title,
  updated_at: new Date().toISOString(),
  document_subtype: 'docs',
  content: 'Erster Absatz',
  creator_name: 'Ich',
  access_type: 'owner',
  group_shares: [],
});

type SiteItem = Extract<MediathekItem, { kind: 'site' }>;

const siteEntry = (subdomain: string, title: string): SiteItem => ({
  kind: 'site',
  id: subdomain,
  subdomain,
  site_title: title,
  is_published: true,
  last_published: null,
  moderation: 'ok',
  updated_at: new Date().toISOString(),
  profile_image: null,
  theme: null,
  preview: null,
  role: 'admin',
  group: null,
  is_creator: true,
  public_origin: 'https://grsites.de',
});

type Entry =
  MediaItem | VideoContentItem | CanvasContentItem | VideoProjectItem | OfficeEntryItem | SiteItem;

const titleOf = (entry: Entry) =>
  'kind' in entry && entry.kind === 'site' ? entry.site_title : entry.title;

const toWire = (entry: Entry): MediathekItem =>
  'kind' in entry
    ? entry
    : {
        kind: 'media',
        ...entry,
        duration: entry.duration ?? null,
        imageType: entry.imageType ?? null,
        imageMetadata: null,
        contentOrigin: entry.contentOrigin ?? null,
        status: 'ready',
      };

const mediaTypeOf = (entry: Entry) =>
  'kind' in entry
    ? entry.kind === 'video'
      ? 'video'
      : entry.kind === 'office'
        ? 'office'
        : 'image'
    : entry.mediaType;

let listQueries: URLSearchParams[] = [];
let updates: Array<{ id: string; body: unknown }> = [];
let deletes: string[] = [];
let uploads = 0;

function serve(
  initial: Entry[] = [
    mediaItem('a'),
    mediaItem('b', { mediaType: 'video', mimeType: 'video/mp4', title: 'Rede' }),
  ]
) {
  let items = [...initial];
  listQueries = [];
  updates = [];
  deletes = [];
  uploads = 0;
  server.use(
    http.get(`${API}/sharepic-vorlagen/print`, () =>
      HttpResponse.json({ vorlagen: PRINT_VORLAGEN_FIXTURE })
    ),
    http.get(`${API}/sharepic-vorlagen`, () => HttpResponse.json({ vorlagen: [] })),
    http.get(`${API}/auth/templates/popular`, () =>
      HttpResponse.json({ success: true, items: [] })
    ),
    http.get(`${API}/video-projects`, () => HttpResponse.json([])),
    http.get(`${API}/content/mediathek`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const typ = params.get('typ');
      listQueries.push(params);
      const search = params.get('search')?.toLowerCase();
      const format = params.get('format');
      const data = items.filter(
        (item) =>
          (!typ ||
            typ === 'all' ||
            (typ === 'reel' && 'kind' in item && item.kind === 'video') ||
            (typ === 'design' && 'kind' in item && item.kind === 'canvas') ||
            (typ === 'doc' && 'kind' in item && item.kind === 'office') ||
            (typ === 'site' && 'kind' in item && item.kind === 'site') ||
            mediaTypeOf(item) === typ) &&
          (!format || ('kind' in item && item.kind === 'canvas' && item.format === format)) &&
          (!search || (titleOf(item) ?? '').toLowerCase().includes(search))
      );
      return HttpResponse.json({
        items: data.map(toWire),
        total: data.length,
        limit: 50,
        offset: 0,
        hasMore: false,
      });
    }),
    http.post(`${API}/canvas/:id/clone`, ({ params }) => {
      const source = items.find((item) => item.id === params.id);
      if (!source || !('kind' in source) || source.kind !== 'canvas') {
        return HttpResponse.json({ error: 'nicht gefunden' }, { status: 404 });
      }
      items = [{ ...source, id: `${source.id}-kopie`, title: `${source.title} (Kopie)` }, ...items];
      return HttpResponse.json({ newCanvasId: `${source.id}-kopie` }, { status: 201 });
    }),
    http.post(`${API}/subtitler/projects/:id/duplicate`, ({ params }) => {
      const source = items.find((item) => item.id === params.id);
      if (!source || !('kind' in source) || source.kind !== 'video') {
        return HttpResponse.json({ success: false, error: 'x' }, { status: 404 });
      }
      items = [{ ...source, id: `${source.id}-kopie`, title: `Kopie: ${source.title}` }, ...items];
      return HttpResponse.json(
        { success: true, project: { id: `${source.id}-kopie` } },
        { status: 201 }
      );
    }),
    http.post(`${API}/video-projects/:id/duplicate`, ({ params }) => {
      const source = items.find((item) => item.id === params.id);
      if (!source || !('kind' in source) || source.kind !== 'videoProject') {
        return HttpResponse.json({ error: 'x' }, { status: 404 });
      }
      items = [{ ...source, id: `${source.id}-kopie`, title: `Kopie: ${source.title}` }, ...items];
      return HttpResponse.json(
        {
          id: `${source.id}-kopie`,
          slug: `kopie-${source.id}`,
          title: `Kopie: ${source.title}`,
          aspect_ratio: '9:16',
          created_at: source.date,
          updated_at: source.date,
          can_edit: true,
        },
        { status: 201 }
      );
    }),
    http.patch(`${API}/canvas/:id`, async ({ params, request }) => {
      const { title } = (await request.json()) as { title: string };
      items = items.map((item) => (item.id === params.id ? { ...item, title } : item));
      return HttpResponse.json({ message: 'ok' });
    }),
    http.put(`${API}/media/:id`, async ({ params, request }) => {
      const body = await request.json();
      updates.push({ id: String(params.id), body });
      items = items.map((item) =>
        item.id === params.id && !('kind' in item)
          ? { ...item, title: (body as { title: string }).title }
          : item
      );
      return HttpResponse.json({ success: true, data: { id: params.id } });
    }),
    http.put(`${API}/subtitler/projects/:id`, async ({ params, request }) => {
      const { title } = (await request.json()) as { title: string };
      updates.push({ id: String(params.id), body: { title } });
      items = items.map((item) => (item.id === params.id ? { ...item, title } : item));
      return HttpResponse.json({ success: true, project: { id: params.id, title } });
    }),
    http.delete(`${API}/subtitler/projects/:id`, ({ params }) => {
      deletes.push(String(params.id));
      items = items.filter((item) => item.id !== params.id);
      return HttpResponse.json({ success: true });
    }),
    http.delete(`${API}/media/:id`, ({ params }) => {
      deletes.push(String(params.id));
      items = items.filter((item) => item.id !== params.id);
      return HttpResponse.json({ success: true });
    }),
    http.post(`${API}/media/upload`, () => {
      uploads += 1;
      const created = mediaItem(`neu${uploads}`);
      items = [created, ...items];
      return HttpResponse.json(
        {
          success: true,
          data: {
            id: created.id,
            shareToken: created.shareToken,
            shareUrl: '',
            mediaType: 'image',
            createdAt: created.createdAt,
          },
        },
        { status: 201 }
      );
    })
  );
}

/** The section „Deine Inhalte". */
const library = async () =>
  within(
    (await screen.findByRole('heading', { level: 2, name: 'Deine Inhalte' })).closest('section')!
  );

function Where() {
  return <output aria-label="Adresse">{useLocation().search}</output>;
}

function CanvasProbe() {
  const location = useLocation();
  const state = location.state as { openTab?: string } | null;
  return (
    <p>
      Canvas-Editor {location.pathname} {state?.openTab ?? ''}
    </p>
  );
}

function SitesProbe() {
  return <p>Sites {useLocation().pathname}</p>;
}

function VideoEditorProbe() {
  return <p>Video-Editor {useLocation().search}</p>;
}

function VideoProjectProbe() {
  const { pathname, search } = useLocation();
  return <p>Videoprojekt {pathname + search}</p>;
}

function renderPage(route = '/studio') {
  return renderWithProviders(
    <Routes>
      <Route
        path="/studio"
        element={
          <>
            <Announcer />
            <WorkplacePage />
            <Where />
          </>
        }
      />
      <Route path="/studio/canvas/:id" element={<CanvasProbe />} />
      <Route path="/studio/videoeditor" element={<VideoEditorProbe />} />
      <Route path="/studio/videoeditor/:slug" element={<VideoProjectProbe />} />
      <Route path="/chat" element={<p>Chat</p>} />
      <Route path="/sites/:handle" element={<SitesProbe />} />
      <Route path="/boards/:id" element={<p>Whiteboard-Editor</p>} />
    </Routes>,
    { route }
  );
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: API, authMode: 'cookie' }));
});

beforeEach(() => {
  localStorage.clear();
  useAuthStore.setState({ user: null });
});

describe('WorkplacePage', () => {
  it('shows the formats and the library under one page heading', async () => {
    serve();
    const { container } = renderPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Woran arbeitest du heute?' })
    ).toBeInTheDocument();
    const tiles = within(screen.getByRole('navigation', { name: 'Neu erstellen' }));
    expect(tiles.getByRole('link', { name: 'Instagram-Beitrag' })).toHaveAttribute(
      'href',
      '/studio/sharepic/neu?format=post-portrait'
    );
    expect(tiles.getByRole('link', { name: 'Video' })).toHaveAttribute('href', '/video');
    expect(tiles.getByRole('button', { name: 'Dokument' })).toBeInTheDocument();
    for (const name of [/^Social Media/, /^Profilbild & Sticker/, /^Office/, /^Weitere/]) {
      expect(tiles.getByRole('button', { name })).toHaveAttribute('aria-expanded', 'false');
    }
    expect((await library()).getByRole('button', { name: 'Importieren' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sticker & Hintergründe' })).toHaveAttribute(
      'href',
      '/studio/sticker'
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Deine Inhalte' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Bild a' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rede' })).toBeInTheDocument();
    expect(screen.getByText(/^Video · /)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('follows the server: its tiles and sections, a tile this build does not know as a link', async () => {
    serve();
    server.use(
      http.get(`${API}/workplace`, () =>
        HttpResponse.json({
          sections: ['library', 'formats', 'kommt-spaeter'],
          tiles: [
            {
              id: 'story',
              title: 'Instagram-Story',
              detail: '9:16',
              ratio: [9, 16],
              href: '/studio/sharepic/neu?format=story-portrait',
              embeddable: true,
            },
            {
              id: 'flyer-2027',
              title: 'Flyer',
              detail: 'A5',
              ratio: [148, 210],
              href: '/studio/flyer/neu',
              embeddable: false,
            },
          ],
        })
      )
    );
    renderPage();

    const formats = within(await screen.findByRole('navigation', { name: 'Neu erstellen' }));
    expect(await formats.findByRole('link', { name: 'Flyer' })).toHaveAttribute(
      'href',
      '/studio/flyer/neu'
    );
    expect(formats.queryByRole('link', { name: 'Instagram-Beitrag' })).toBeNull();
    // „Deine Inhalte" now comes before the formats; the Vorlagen sections are gone.
    const library = screen.getByRole('heading', { level: 2, name: 'Deine Inhalte' });
    expect(
      library.compareDocumentPosition(screen.getByRole('navigation', { name: 'Neu erstellen' })) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Vorlagen durchsuchen' })).toBeNull();
  });

  it('offers the kinds of Vorlagen the catalogue holds', async () => {
    serve();
    renderPage();

    const section = within(await screen.findByRole('region', { name: 'Vorlagen durchsuchen' }));
    expect(section.getByRole('link', { name: 'Visitenkarte' })).toHaveAttribute(
      'href',
      '/vorlagen?cat=print&druck=visitenkarte'
    );
    expect(section.queryByRole('link', { name: 'Zitat' })).toBeNull();
  });

  it('creates a whiteboard from its tile and opens it', async () => {
    serve();
    server.use(
      http.post(`${API}/boards`, () =>
        HttpResponse.json({ id: 'wb1', title: 'Neues Whiteboard' }, { status: 201 })
      )
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^Office/ }));
    await user.click(await screen.findByRole('button', { name: 'Whiteboard' }));
    expect(await screen.findByText('Whiteboard-Editor')).toBeInTheDocument();
  });

  it('filters by type through the filter menu and keeps it in the address', async () => {
    serve();
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: 'Bild a' });

    await user.click(screen.getByRole('button', { name: 'Filter' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Videos' }));

    expect(screen.getByLabelText('Adresse')).toHaveTextContent('?typ=video');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Bild a' })).toBeNull());
    expect(listQueries.at(-1)?.get('typ')).toBe('video');
    expect(screen.getByRole('button', { name: 'Filter: Videos' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Filter: Videos' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Alle' }));
    expect(await screen.findByRole('button', { name: 'Bild a' })).toBeInTheDocument();
  });

  it('opens a type filter from the address', async () => {
    serve();
    renderPage('/studio?typ=video');
    expect(await screen.findByRole('button', { name: 'Rede' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bild a' })).toBeNull();
    expect(listQueries[0]?.get('typ')).toBe('video');
  });

  it('lists documents beside the media and asks the API for them', async () => {
    serve([mediaItem('a'), officeDoc('doc-1', 'Antrag Radweg')]);
    renderPage();

    expect((await screen.findAllByText('Antrag Radweg')).length).toBeGreaterThan(0);
    expect(listQueries[0]?.get('office')).toBe('1');
  });

  it('searches as you type, after a pause', async () => {
    serve();
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: 'Bild a' });

    await user.type(screen.getByRole('searchbox', { name: 'Format oder Inhalt suchen' }), 'rede');

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Bild a' })).toBeNull());
    expect(listQueries.at(-1)?.get('search')).toBe('rede');
    expect(screen.getByRole('button', { name: 'Rede' })).toBeInTheDocument();
  });

  it('puts matching formats in place of the groups while typing', async () => {
    serve();
    const user = userEvent.setup();
    renderPage();
    const field = screen.getByRole('searchbox', { name: 'Format oder Inhalt suchen' });

    await user.type(field, 'insta');
    const results = within(screen.getByRole('list', { name: 'Passende Formate' }));
    expect(results.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Instagram-Beitrag',
      'Instagram-Story',
    ]);
    await waitFor(() =>
      expect(document.querySelector('[data-announcer="polite"]')).toHaveTextContent(
        '2 Formate gefunden'
      )
    );
    expect(screen.queryByRole('heading', { name: 'Für dich' })).toBeNull();

    await user.clear(field);
    await user.type(field, 'xyz');
    expect(
      screen.getByText('Kein Format gefunden. Drück Enter, um deine Inhalte zu durchsuchen.')
    ).toBeInTheDocument();

    await user.clear(field);
    expect(screen.getByRole('heading', { name: 'Für dich' })).toBeInTheDocument();
  });

  it('goes on to the own content on Enter', async () => {
    serve();
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('button', { name: 'Bild a' });

    await user.type(
      screen.getByRole('searchbox', { name: 'Format oder Inhalt suchen' }),
      'rede{Enter}'
    );

    expect(screen.getByRole('heading', { name: 'Deine Inhalte' })).toHaveFocus();
    await waitFor(() => expect(listQueries.at(-1)?.get('search')).toBe('rede'));
  });

  it('says so and offers the way back when a filter finds nothing', async () => {
    serve([mediaItem('a')]);
    const user = userEvent.setup();
    renderPage('/studio?typ=audio');

    expect(await screen.findByText('Nichts gefunden')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alle Inhalte anzeigen' }));
    expect(await screen.findByRole('button', { name: 'Bild a' })).toBeInTheDocument();
  });

  it('explains how to fill an empty library', async () => {
    serve([]);
    renderPage();
    expect(await screen.findByText('Noch keine Inhalte')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alle Inhalte anzeigen' })).toBeNull();
  });

  it('edits title and alt text in the detail dialog', async () => {
    serve();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Bild a' }));
    const dialog = await screen.findByRole('dialog', { name: 'Bild a' });
    const save = within(dialog).getByRole('button', { name: 'Speichern' });
    expect(save).toBeDisabled();

    const title = within(dialog).getByLabelText('Titel');
    await user.clear(title);
    await user.type(title, 'Windrad');
    await user.type(within(dialog).getByLabelText('Alt-Text'), 'Ein Windrad');
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(updates).toEqual([{ id: 'a', body: { title: 'Windrad', altText: 'Ein Windrad' } }]);
    expect(await screen.findByRole('button', { name: 'Windrad' })).toBeInTheDocument();
  });

  it('moves an item to the trash from the card menu', async () => {
    serve();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Aktionen für Bild a' }));
    await user.click(await screen.findByRole('menuitem', { name: 'In den Papierkorb' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Bild a' })).toBeNull());
    expect(deletes).toEqual(['a']);
  });

  it('uploads dropped files one by one and reports each', async () => {
    serve([]);
    renderPage();
    await screen.findByText('Noch keine Inhalte');
    const page = screen.getByRole('heading', { level: 1 }).closest('div.relative')!;

    fireEvent.drop(page, {
      dataTransfer: {
        types: ['Files'],
        files: [
          new File(['a'], 'foto.png', { type: 'image/png' }),
          new File(['b'], 'notiz.txt', { type: 'text/plain' }),
        ],
      },
    });

    expect(await screen.findByText('Hochgeladen')).toBeInTheDocument();
    expect(
      await screen.findByText(
        /Dateityp nicht unterstützt\. Erlaubt: JPEG, PNG, WebP, GIF, MP4, WebM, MOV/
      )
    ).toBeInTheDocument();
    expect(uploads).toBe(1);
    expect(await screen.findByRole('button', { name: 'Bild neu1' })).toBeInTheDocument();
  });

  it('lists Reels and canvas Sharepics next to the files', async () => {
    serve([mediaItem('a'), reel('r1', 'Wahlkampf-Reel'), canvas('c1', 'Plakat')]);
    renderPage();

    expect(await screen.findByRole('button', { name: 'Wahlkampf-Reel' })).toBeInTheDocument();
    expect((await library()).getByRole('button', { name: 'Plakat' })).toBeInTheDocument();
    expect(screen.getByText(/^Reel · /)).toBeInTheDocument();
  });

  it('opens Reels only from the address filter', async () => {
    serve([mediaItem('a'), reel('r1', 'Wahlkampf-Reel')]);
    renderPage('/studio?typ=reel');

    expect(await screen.findByRole('button', { name: 'Wahlkampf-Reel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bild a' })).toBeNull();
    expect(listQueries[0]?.get('typ')).toBe('reel');
  });

  it('opens a canvas Sharepic in its editor', async () => {
    serve([canvas('c1', 'Plakat')]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await (await library()).findByRole('button', { name: 'Plakat' }));

    expect(await screen.findByText(/^Canvas-Editor/)).toBeInTheDocument();
  });

  it('names a design after its format and narrows the list to one format', async () => {
    serve([
      mediaItem('a'),
      canvas('c1', 'Infostand', 'story-portrait'),
      canvas('c2', 'Rundbrief', 'newsletter-header'),
    ]);
    const user = userEvent.setup();
    renderPage('/studio?typ=design');
    const list = await library();

    expect(await list.findByText(/^Story · /)).toBeInTheDocument();
    expect(list.getByText(/^Newsletter-Header · /)).toBeInTheDocument();
    expect(list.queryByRole('button', { name: 'Bild a' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Format' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Instagram-Story · 9:16' }));

    expect(screen.getByLabelText('Adresse')).toHaveTextContent('format=story-portrait');
    await waitFor(() => expect(list.queryByRole('button', { name: 'Rundbrief' })).toBeNull());
    expect(list.getByRole('button', { name: 'Infostand' })).toBeInTheDocument();
  });

  it('duplicates a design from its card menu', async () => {
    serve([canvas('c1', 'Infostand', 'post-portrait')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Infostand' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Duplizieren' }));

    expect(await list.findByRole('button', { name: 'Infostand (Kopie)' })).toBeInTheDocument();
    expect(list.getByRole('button', { name: 'Infostand' })).toBeInTheDocument();
  });

  it('renames a design from its card menu', async () => {
    serve([canvas('c1', 'Infostand', 'post-portrait')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Infostand' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Umbenennen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Umbenennen' });
    const field = within(dialog).getByRole('textbox', { name: 'Titel' });
    await user.clear(field);
    await user.type(field, 'Infostand Mai');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    expect(await list.findByRole('button', { name: 'Infostand Mai' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('offers „Größe ändern“ only for sharepic sizes, without the size the design has', async () => {
    serve([
      canvas('c1', 'Infostand', 'story-portrait'),
      canvas('c2', 'Rundbrief', 'newsletter-header'),
    ]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Rundbrief' }));
    expect(await screen.findByRole('menuitem', { name: 'Herunterladen' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Teilen' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Als Vorlage speichern' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Größe ändern' })).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(await list.findByRole('button', { name: 'Aktionen für Infostand' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Größe ändern' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Instagram-Beitrag · 4:5' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Instagram-Story · 9:16' })).toBeNull();
  });

  it('opens a design with the editor chat from „Im Chat bearbeiten“', async () => {
    serve([canvas('c1', 'Infostand', 'post-portrait')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Infostand' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Im Chat bearbeiten' }));

    expect(await screen.findByText('Canvas-Editor /studio/canvas/c1 chat')).toBeInTheDocument();
  });

  it('renames a Reel through the subtitler project', async () => {
    serve([reel('r1', 'Wahlkampf-Reel')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Wahlkampf-Reel' }));
    expect(await screen.findByRole('menuitem', { name: 'Herunterladen' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Teilen' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Umbenennen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Umbenennen' });
    const field = within(dialog).getByRole('textbox', { name: 'Titel' });
    await user.clear(field);
    await user.type(field, 'Reel Mai');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));

    expect(await list.findByRole('button', { name: 'Reel Mai' })).toBeInTheDocument();
    expect(updates).toEqual([{ id: 'r1', body: { title: 'Reel Mai' } }]);
  });

  it('hands a Reel to the Video-Editor', async () => {
    serve([reel('r1', 'Wahlkampf-Reel')]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Aktionen für Wahlkampf-Reel' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Im Video-Editor öffnen' }));

    expect(await screen.findByText('Video-Editor ?untertitel=r1')).toBeInTheDocument();
  });

  it('renames a file and opens an image as a new design from the card menu', async () => {
    serve([mediaItem('a')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Bild a' }));
    expect(screen.queryByRole('menuitem', { name: 'Untertiteln' })).toBeNull();
    await user.click(await screen.findByRole('menuitem', { name: 'Umbenennen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Umbenennen' });
    const field = within(dialog).getByRole('textbox', { name: 'Titel' });
    await user.clear(field);
    await user.type(field, 'Plakatmotiv');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(await list.findByRole('button', { name: 'Plakatmotiv' })).toBeInTheDocument();
    expect(updates).toEqual([{ id: 'a', body: { title: 'Plakatmotiv' } }]);

    await user.click(list.getByRole('button', { name: 'Aktionen für Plakatmotiv' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Als Design öffnen' }));

    expect(await screen.findByText(/^Canvas-Editor \/studio\/canvas\/neu/)).toBeInTheDocument();
    expect(designActions.openImageAsDesign).toHaveBeenCalledWith(expect.anything(), {
      shareToken: 'tok-a',
      title: 'Plakatmotiv',
    });
  });

  it('copies a design into another size and opens the copy', async () => {
    serve([canvas('c1', 'Infostand', 'post-portrait')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Infostand' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Größe ändern' }));
    // A submenu item takes the keyboard: jsdom has no pointer geometry for Radix' hover grace.
    (await screen.findByRole('menuitem', { name: 'Instagram-Story · 9:16' })).focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText(/^Canvas-Editor \/studio\/canvas\/kopie/)).toBeInTheDocument();
    expect(designActions.copyDesignInSize).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'c1' }),
      'story-portrait'
    );
  });

  it('offers no design-only actions on a Reel, and duplicates it', async () => {
    serve([reel('r1', 'Wahlkampf-Reel')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Wahlkampf-Reel' }));
    expect(await screen.findByRole('menuitem', { name: /Papierkorb/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Als Vorlage speichern' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Im Chat bearbeiten' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Duplizieren' }));

    expect(await list.findByRole('button', { name: 'Kopie: Wahlkampf-Reel' })).toBeInTheDocument();
  });

  it('duplicates a Video-Editor project', async () => {
    serve([videoProject('v1', 'Sommerfest')]);
    const user = userEvent.setup();
    renderPage();
    const list = await library();

    await user.click(await list.findByRole('button', { name: 'Aktionen für Sommerfest' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Duplizieren' }));

    expect(await list.findByRole('button', { name: 'Kopie: Sommerfest' })).toBeInTheDocument();
  });

  it('downloads a Video-Editor project by opening it with the export order', async () => {
    serve([videoProject('v1', 'Sommerfest')]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Aktionen für Sommerfest' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Herunterladen' }));

    expect(
      await screen.findByText('Videoprojekt /studio/videoeditor/schnitt-v1?export=1')
    ).toBeInTheDocument();
  });

  it('shares a Video-Editor project with its editor link', async () => {
    serve([videoProject('v1', 'Sommerfest')]);
    server.use(
      http.get(`${API}/docs/v1/permissions`, () => HttpResponse.json([])),
      http.get(`${API}/docs/v1/share`, () =>
        HttpResponse.json({ share_mode: 'authenticated', share_permission: 'editor' })
      ),
      http.get(`${API}/docs/groups/me`, () => HttpResponse.json([])),
      http.get(`${API}/docs/v1/groups`, () => HttpResponse.json([]))
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Aktionen für Sommerfest' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Teilen' }));

    const dialog = await screen.findByRole('dialog', { name: 'Videoprojekt teilen' });
    expect(
      await within(dialog).findByDisplayValue('http://localhost/studio/videoeditor/schnitt-v1')
    ).toBeInTheDocument();
  });

  it('opens a Mediathek video in the Video-Editor', async () => {
    serve([mediaItem('b', { mediaType: 'video', mimeType: 'video/mp4', title: 'Rede' })]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Aktionen für Rede' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Im Video-Editor öffnen' }));

    expect(await screen.findByText('Video-Editor ?mediathek=b')).toBeInTheDocument();
  });

  it('moves a Reel to the trash through its own endpoint', async () => {
    serve([reel('r1', 'Wahlkampf-Reel')]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Aktionen für Wahlkampf-Reel' }));
    await user.click(await screen.findByRole('menuitem', { name: 'In den Papierkorb' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Wahlkampf-Reel' })).toBeNull()
    );
    expect(deletes).toEqual(['r1']);
  });

  it('opens on two rows and shows the rest on „Mehr anzeigen“', async () => {
    // jsdom has no layout: fake a two-column grid that reports itself once observed.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly cb: () => void) {}
        observe() {
          this.cb();
        }
        disconnect() {}
      }
    );
    const realStyle = window.getComputedStyle.bind(window);
    const styleSpy = vi
      .spyOn(window, 'getComputedStyle')
      .mockImplementation((el, pseudo) =>
        typeof el.className === 'string' && el.className.includes('auto-fill')
          ? ({ gridTemplateColumns: '100px 100px' } as CSSStyleDeclaration)
          : realStyle(el, pseudo)
      );
    try {
      serve(['a', 'b', 'c', 'd', 'e'].map((id) => mediaItem(id)));
      const user = userEvent.setup();
      renderPage();

      expect(await screen.findByRole('button', { name: 'Bild d' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Bild e' })).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Mehr anzeigen' }));
      expect(screen.getByRole('button', { name: 'Bild e' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mehr anzeigen' })).toBeNull();
    } finally {
      styleSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('keeps the drop hint while the pointer moves across tiles', async () => {
    serve();
    renderPage();
    const tile = await screen.findByRole('button', { name: 'Bild a' });
    const page = screen.getByRole('heading', { level: 1 }).closest('div.relative')!;
    const files = { types: ['Files'], files: [] };

    fireEvent.dragEnter(page, { dataTransfer: files });
    fireEvent.dragEnter(tile, { dataTransfer: files });
    fireEvent.dragLeave(page, { dataTransfer: files });
    expect(screen.getByText('Dateien hier ablegen')).toBeInTheDocument();

    fireEvent.dragLeave(tile, { dataTransfer: files });
    expect(screen.queryByText('Dateien hier ablegen')).toBeNull();
  });

  describe('Websites', () => {
    // Both are lazy; the first import transforms the whole Sites package, longer than `findBy` waits.
    beforeAll(async () => {
      await Promise.all([import('../sites/SiteLibraryCard'), import('../sites/SiteChatbots')]);
    }, 60_000);

    const unlockSites = () =>
      useAuthStore.setState({ user: { id: 'u', sites_unlocked: true } as never });

    function serveSites(entries: Entry[], chatbots: unknown[] = []) {
      serve(entries);
      server.use(
        http.get(`${API}/chatbots`, () =>
          HttpResponse.json({ chatbots, limit: 10, publicOrigin: 'https://grsites.de' })
        )
      );
    }

    const chatbot = {
      id: 'b1',
      slug: 'frag-anna-ab12cd',
      url: 'https://grsites.de/bot/frag-anna-ab12cd',
      name: 'Frag Anna',
      enabled: true,
      problem: null,
      site: null,
      questions_today: 3,
    };

    it('asks for sites and shows one as a card that opens its editor', async () => {
      unlockSites();
      serveSites([siteEntry('anna', 'Anna'), mediaItem('a')]);
      renderPage();

      const card = await screen.findByRole('link', { name: 'Anna bearbeiten' });
      expect(card).toHaveAttribute('href', '/sites/anna');
      expect(screen.getByRole('button', { name: 'Bild a' })).toBeInTheDocument();
      expect(listQueries[0]?.get('sites')).toBe('1');

      await userEvent.click(card);
      expect(await screen.findByText('Sites /sites/anna')).toBeInTheDocument();
    });

    it('offers the filter „Websites“ to unlocked accounts', async () => {
      unlockSites();
      serveSites([siteEntry('anna', 'Anna'), mediaItem('a')]);
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole('button', { name: 'Filter' }));
      await user.click(await screen.findByRole('menuitemradio', { name: 'Websites' }));
      expect(await screen.findByRole('button', { name: 'Filter: Websites' })).toBeInTheDocument();
      expect(screen.getByLabelText('Adresse')).toHaveTextContent('?typ=site');
      expect(listQueries.at(-1)?.get('typ')).toBe('site');
    });

    it('has no filter „Websites“ without Sites and reads ?typ=site as everything', async () => {
      serveSites([mediaItem('a')], [chatbot]);
      const user = userEvent.setup();
      renderPage('/studio?typ=site');

      expect(await screen.findByRole('button', { name: 'Bild a' })).toBeInTheDocument();
      expect(listQueries[0]?.get('typ') ?? 'all').toBe('all');
      expect(screen.queryByRole('region', { name: 'Chatbots' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Filter' }));
      expect(await screen.findByRole('menuitemradio', { name: 'Boards' })).toBeInTheDocument();
      expect(screen.queryByRole('menuitemradio', { name: 'Websites' })).toBeNull();
    });

    it('shows the Chatbots in the filter „Websites“', async () => {
      unlockSites();
      serveSites([siteEntry('anna', 'Anna')], [chatbot]);
      const { container } = renderPage('/studio?typ=site');

      const chatbots = within(await screen.findByRole('region', { name: 'Chatbots' }));
      expect(chatbots.getByRole('link', { name: /Frag Anna/ })).toHaveAttribute(
        'href',
        '/sites/chatbots/frag-anna-ab12cd'
      );
      expect(await screen.findByRole('link', { name: 'Anna bearbeiten' })).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it('keeps the Chatbots out of „Alle“', async () => {
      unlockSites();
      serveSites([siteEntry('anna', 'Anna')], [chatbot]);
      renderPage();

      expect(await screen.findByRole('link', { name: 'Anna bearbeiten' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Chatbots' })).toBeNull();
    });

    it('offers to create a website when there is none, with the Chatbots below', async () => {
      unlockSites();
      serveSites([mediaItem('a')], [chatbot]);
      renderPage('/studio?typ=site');

      expect(await screen.findByText('Noch keine Website')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Website erstellen' })).toHaveAttribute(
        'href',
        '/sites/erstellen'
      );
      expect(await screen.findByRole('region', { name: 'Chatbots' })).toBeInTheDocument();
    });

    it('says „Nichts gefunden“ for a search without a match', async () => {
      unlockSites();
      serveSites([siteEntry('anna', 'Anna')]);
      renderPage('/studio?typ=site');

      expect(await screen.findByRole('link', { name: 'Anna bearbeiten' })).toBeInTheDocument();
      await userEvent.type(screen.getByRole('searchbox'), 'zzz');
      expect(await screen.findByText('Nichts gefunden')).toBeInTheDocument();
      expect(screen.queryByText('Noch keine Website')).toBeNull();
    });
  });
});
