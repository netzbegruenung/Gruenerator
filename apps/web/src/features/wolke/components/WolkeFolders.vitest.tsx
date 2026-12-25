import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { toast, Toaster } from '@gruenerator/ui';
import { type ConnectionTestResult, type ShareLink } from '@gruenerator/wolke';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';

import WolkeFolders from './WolkeFolders';

import { axe, renderWithProviders, screen, waitFor, within } from '@/test-utils';

const API = 'http://localhost/api';
const LINKS = `${API}/nextcloud/share-links`;
const urlOf = (token: string) => `https://wolke.example/s/${token}`;

const groups = vi.hoisted(() => ({
  data: [
    { id: 'g1', name: 'Projekt A', member_count: 6 },
    { id: 'g2', name: 'Projekt B', member_count: 1 },
  ],
}));
vi.mock('@gruenerator/shared/groups', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUserGroups: () => ({ ...groups, isPending: false, isError: false }),
}));

/** Ein kleiner Server: Verbindungen, Prüfergebnis je Verbindung, Projekte. */
let links: ShareLink[];
let status: ConnectionTestResult;
let shared: Record<string, string[]>;
let requests: { method: string; path: string; body: unknown }[];

function link(id: string, overrides: Partial<ShareLink> = {}): ShareLink {
  return {
    id,
    label: `Ordner ${id}`,
    share_link: urlOf(`token${id}12345`),
    is_active: true,
    has_password: false,
    mcp_enabled: false,
    write_enabled: false,
    ...overrides,
  };
}

const sent = (method: string) => requests.filter((request) => request.method === method);

beforeAll(() => {
  // jsdom kennt es nicht, sonner ruft es beim Klick auf einen Toast.
  Element.prototype.setPointerCapture ??= () => {};
  setGlobalApiClient(createApiClient({ baseURL: API, authMode: 'cookie' }));
});

beforeEach(() => {
  links = [link('a'), link('b')];
  status = { success: true, canWrite: true, folderName: 'Aus der Wolke' };
  shared = {};
  requests = [];
  let trash: { link: ShareLink; groups: string[] } | null = null;

  const record = async (request: Request) => {
    const text = await request.text();
    requests.push({
      method: request.method,
      path: new URL(request.url).pathname.replace('/api', ''),
      body: text ? JSON.parse(text) : null,
    });
  };
  server.use(
    http.get(LINKS, () => HttpResponse.json({ success: true, shareLinks: links })),
    http.get(`${LINKS}/:id/groups`, ({ params }) =>
      HttpResponse.json({
        success: true,
        groups: (shared[String(params.id)] ?? []).map((groupId) => ({
          groupId,
          groupName: groups.data.find((group) => group.id === groupId)?.name,
          sharedAt: '2026-12-01T00:00:00Z',
        })),
      })
    ),
    http.post(`${API}/nextcloud/test-connection`, () => HttpResponse.json(status)),
    http.put(`${LINKS}/:id`, async ({ request, params }) => {
      await record(request);
      const body = requests.at(-1)?.body as Record<string, unknown>;
      const { password, ...fields } = body;
      links = links.map((entry) =>
        entry.id === params.id
          ? { ...entry, ...fields, ...('password' in body ? { has_password: !!password } : {}) }
          : entry
      );
      return HttpResponse.json(links.find((entry) => entry.id === params.id));
    }),
    http.delete(`${LINKS}/:id`, async ({ request, params }) => {
      await record(request);
      const id = String(params.id);
      trash = { link: links.find((entry) => entry.id === id)!, groups: shared[id] ?? [] };
      links = links.filter((entry) => entry.id !== id);
      delete shared[id];
      return HttpResponse.json({ success: true, deletedId: id, undoable: true });
    }),
    http.post(`${LINKS}/:id/restore`, async ({ request }) => {
      await record(request);
      links = [...links, trash!.link];
      shared[trash!.link.id] = trash!.groups;
      return HttpResponse.json({ success: true, shareLink: trash!.link });
    }),
    http.post(`${LINKS}/:id/renew`, async ({ request, params }) => {
      await record(request);
      return HttpResponse.json({
        success: true,
        shareLink: links.find((entry) => entry.id === params.id),
        writeRevoked: false,
      });
    }),
    http.post(LINKS, async ({ request }) => {
      await record(request);
      const body = requests.at(-1)?.body as { shareLink: string; label: string };
      const added = link('neu', { label: body.label, share_link: body.shareLink });
      links = [...links, added];
      return HttpResponse.json({ success: true, shareLink: added }, { status: 201 });
    }),
    http.post(`${API}/auth/groups/:id/share`, async ({ request, params }) => {
      await record(request);
      shared.a = [...(shared.a ?? []), String(params.id)];
      return HttpResponse.json({ success: true });
    }),
    http.delete(`${API}/auth/groups/:id/share`, async ({ request, params }) => {
      await record(request);
      shared.a = (shared.a ?? []).filter((id) => id !== params.id);
      return HttpResponse.json({ success: true });
    })
  );
});

afterEach(() => {
  server.resetHandlers();
  toast.dismiss();
  window.innerWidth = 1024;
});

function renderFolders() {
  return renderWithProviders(
    <>
      <WolkeFolders />
      <Toaster />
    </>
  );
}

type User = ReturnType<typeof renderFolders>['user'];

async function choose(user: User, folder: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Weitere Aktionen für ${folder}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('overview', () => {
  it('is a table with row headers and passes axe', async () => {
    links = [link('a', { has_password: true })];
    shared = { a: ['g1', 'g2'] };
    const { container } = renderFolders();
    expect(await screen.findByRole('rowheader')).toHaveTextContent('Ordner a');
    expect(screen.getByRole('columnheader', { name: 'Grünerator darf' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Mit Passwort' })).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Mit 2 Projekten geteilt: Projekt A, Projekt B' })
    ).toHaveTextContent('2');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('names an unnamed folder after the end of its link', async () => {
    links = [link('a', { label: '', share_link: urlOf('fPHnkTSwCJgtrpn') })];
    renderFolders();
    expect(await screen.findByText('Unbenannter Ordner (…gtrpn)')).toBeInTheDocument();
  });

  it('says so when nothing is connected, and does not when loading failed', async () => {
    links = [];
    const { unmount } = renderFolders();
    expect(await screen.findByText('Noch kein Ordner verbunden')).toBeInTheDocument();
    unmount();

    server.use(http.get(LINKS, () => HttpResponse.json({}, { status: 500 })));
    renderFolders();
    expect(await screen.findByText(/konnten nicht geladen werden/)).toBeInTheDocument();
    expect(screen.queryByText('Noch kein Ordner verbunden')).not.toBeInTheDocument();
  });
});

describe('write right', () => {
  const openAccess = async (user: User) =>
    user.click(await screen.findByRole('button', { name: /^Grünerator darf in Ordner a/ }));

  it('saves the choice right away', async () => {
    links = [link('a')];
    const { user } = renderFolders();
    await openAccess(user);
    await user.click(screen.getByRole('menuitemradio', { name: /Lesen und ablegen/ }));
    expect(
      await screen.findByRole('button', { name: 'Grünerator darf in Ordner a: Lesen und ablegen' })
    ).toBeInTheDocument();
    await waitFor(() => expect(sent('PUT')).toHaveLength(1));
    expect(sent('PUT')[0].body).toEqual({ write_enabled: true });
  });

  it('is locked with the reason when the link allows no editing', async () => {
    links = [link('a')];
    status = { success: true, canWrite: false };
    const { user, queryClient } = renderFolders();
    await waitFor(() =>
      expect(queryClient.getQueryData(['wolke', 'status', 'a'])).toMatchObject({ canWrite: false })
    );
    await openAccess(user);
    const write = screen.getByRole('menuitemradio', { name: /Lesen und ablegen/ });
    expect(write).toHaveAttribute('aria-disabled', 'true');
    expect(write).toHaveTextContent('Braucht einen Link mit „Bearbeiten erlauben“.');
    await user.click(write);
    expect(sent('PUT')).toHaveLength(0);
  });

  // GRUENERATOR-NF: der Grund steht genau einmal da, ohne allgemeinen Hinweis daneben.
  it('goes back and shows the reason once when the server refuses', async () => {
    links = [link('a')];
    const refusal = 'Diese Freigabe erlaubt kein Bearbeiten.';
    server.use(
      http.put(`${LINKS}/a`, () =>
        HttpResponse.json({ code: 'no_write_permission', message: refusal }, { status: 400 })
      )
    );
    const { user, queryClient } = renderFolders();
    await openAccess(user);
    await user.click(screen.getByRole('menuitemradio', { name: /Lesen und ablegen/ }));
    expect(await screen.findAllByText(refusal)).toHaveLength(1);
    expect(
      await screen.findByRole('button', { name: 'Grünerator darf in Ordner a: Nur lesen' })
    ).toBeInTheDocument();
    const [mutation] = queryClient.getMutationCache().getAll();
    expect(mutation.meta).toEqual({ silent: true });
    expect(mutation.state.error).toMatchObject({ status: 400 });
  });
});

it('switches the access for AI apps and takes it back when saving fails', async () => {
  links = [link('a')];
  const { user } = renderFolders();
  const toggle = await screen.findByRole('switch', { name: 'KI-Apps dürfen in Ordner a mitlesen' });
  await user.click(toggle);
  await waitFor(() => expect(sent('PUT')[0]?.body).toEqual({ mcp_enabled: true }));
  expect(toggle).toBeChecked();

  server.use(http.put(`${LINKS}/a`, () => HttpResponse.json({}, { status: 500 })));
  await user.click(toggle);
  expect(await screen.findByText(/hat nicht geklappt/)).toBeInTheDocument();
  await waitFor(() => expect(toggle).toBeChecked());
});

describe('expired link', () => {
  beforeEach(() => {
    links = [link('a', { mcp_enabled: true })];
    status = { success: false, errorCode: 'invalid_link' };
  });

  it('locks the row and offers to renew', async () => {
    renderFolders();
    expect(await screen.findByText('Link abgelaufen')).toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Dateien in Ordner a' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Grünerator darf in/ })).not.toBeInTheDocument();
  });

  it('replaces the link of the same connection', async () => {
    const { user } = renderFolders();
    await user.click(await screen.findByRole('button', { name: 'Erneuern' }));
    const dialog = screen.getByRole('dialog', { name: 'Link erneuern' });
    status = { success: true, canWrite: false };
    await user.type(within(dialog).getByLabelText('Freigabe-Link aus der Wolke'), urlOf('neu99'));
    expect(
      await within(dialog).findByText('Ordner gefunden. Der Link erlaubt Lesen.')
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Erneuern' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent('POST')).toEqual([
      {
        method: 'POST',
        path: '/nextcloud/share-links/a/renew',
        body: { shareLink: urlOf('neu99') },
      },
    ]);
    expect(await screen.findByRole('button', { name: /^Grünerator darf in/ })).toBeInTheDocument();
  });

  it.each([
    [false, /Er erlaubt kein Bearbeiten/],
    [null, /ließ sich nicht abfragen, deshalb ist Ablegen jetzt aus/],
  ])('says why writing is off after renewing (canWrite: %s)', async (canWrite, message) => {
    server.use(
      http.post(`${LINKS}/a/renew`, () =>
        HttpResponse.json({ success: true, shareLink: links[0], writeRevoked: true, canWrite })
      )
    );
    const { user } = renderFolders();
    await user.click(await screen.findByRole('button', { name: 'Erneuern' }));
    const dialog = screen.getByRole('dialog', { name: 'Link erneuern' });
    status = { success: true, canWrite };
    await user.type(within(dialog).getByLabelText('Freigabe-Link aus der Wolke'), urlOf('neu99'));
    const submit = within(dialog).getByRole('button', { name: 'Erneuern' });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('does not call a link expired when the Wolke just does not answer', async () => {
    status = { success: false, errorCode: 'unknown' };
    const { queryClient } = renderFolders();
    await waitFor(() => expect(queryClient.getQueryData(['wolke', 'status', 'a'])).toBeDefined());
    expect(screen.queryByText('Link abgelaufen')).not.toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeEnabled();
  });
});

describe('disconnect', () => {
  it('works without asking and undo brings back rights, password and projects', async () => {
    links = [link('a', { write_enabled: true, mcp_enabled: true, has_password: true }), link('b')];
    shared = { a: ['g1'] };
    const { user } = renderFolders();
    await choose(user, 'Ordner a', 'Trennen');
    expect(await screen.findByText('Ordner getrennt')).toBeInTheDocument();
    expect(screen.queryByText('Ordner a')).not.toBeInTheDocument();
    expect(sent('DELETE')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(await screen.findByText('Ordner a')).toBeInTheDocument();
    expect(sent('POST')[0].path).toBe('/nextcloud/share-links/a/restore');
    expect(
      screen.getByRole('button', { name: 'Grünerator darf in Ordner a: Lesen und ablegen' })
    ).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Ordner a/ })).toBeChecked();
    expect(screen.getByRole('img', { name: 'Mit Passwort' })).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Mit 1 Projekt geteilt: Projekt A' })
    ).toBeInTheDocument();
  });

  it('offers no undo the server cannot keep', async () => {
    server.use(
      http.delete(`${LINKS}/a`, () => HttpResponse.json({ success: true, undoable: false }))
    );
    const { user } = renderFolders();
    await choose(user, 'Ordner a', 'Trennen');
    expect(await screen.findByText('Ordner getrennt')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).not.toBeInTheDocument();
  });
});

describe('password', () => {
  it('is checked before it replaces the stored one, and is never prefilled', async () => {
    links = [link('a', { has_password: true })];
    const { user, baseElement } = renderFolders();
    await choose(user, 'Ordner a', 'Passwort');
    const dialog = screen.getByRole('dialog', { name: 'Passwort für den Ordner' });
    const field = within(dialog).getByLabelText('Passwort');
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('type', 'password');
    await user.click(within(dialog).getByRole('button', { name: 'Passwort anzeigen' }));
    expect(field).toHaveAttribute('type', 'text');
    expect(await axe(baseElement)).toHaveNoViolations();

    status = { success: false, errorCode: 'password_required' };
    await user.type(field, 'falsch');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(await within(dialog).findByText('Das Passwort stimmt nicht.')).toBeInTheDocument();
    expect(sent('PUT')).toHaveLength(0);

    status = { success: true, canWrite: false };
    await user.clear(field);
    await user.type(field, 'richtig');
    await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Passwort gespeichert')).toBeInTheDocument();
    expect(sent('PUT')[0].body).toEqual({ password: 'richtig' });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Weitere Aktionen für Ordner a' })).toHaveFocus()
    );
  });

  it('can be removed only when one is stored', async () => {
    links = [link('a', { has_password: true }), link('b')];
    const { user } = renderFolders();
    await choose(user, 'Ordner b', 'Passwort');
    expect(screen.queryByRole('button', { name: 'Entfernen' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));

    await choose(user, 'Ordner a', 'Passwort');
    await user.click(screen.getByRole('button', { name: 'Entfernen' }));
    expect(await screen.findByText('Passwort entfernt')).toBeInTheDocument();
    expect(sent('PUT')[0].body).toEqual({ password: null });
  });
});

describe('rename', () => {
  it('saves with Enter and gives the focus back', async () => {
    const { user } = renderFolders();
    await choose(user, 'Ordner a', 'Umbenennen');
    const field = await screen.findByRole('textbox', { name: 'Name des Ordners' });
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, ' Fotos {Enter}');
    expect(await screen.findByText('Fotos')).toBeInTheDocument();
    await waitFor(() => expect(sent('PUT')).toHaveLength(1));
    expect(sent('PUT')[0].body).toEqual({ label: 'Fotos' });
    expect(screen.getByRole('button', { name: 'Weitere Aktionen für Fotos' })).toHaveFocus();
  });

  it('discards on Escape and never saves an empty name', async () => {
    const { user } = renderFolders();
    await choose(user, 'Ordner a', 'Umbenennen');
    await user.type(await screen.findByRole('textbox'), 'anders{Escape}');
    expect(screen.getByText('Ordner a')).toBeInTheDocument();

    await choose(user, 'Ordner a', 'Umbenennen');
    await user.clear(await screen.findByRole('textbox'));
    await user.tab();
    expect(await screen.findByText('Ordner a')).toBeInTheDocument();
    expect(sent('PUT')).toHaveLength(0);
  });
});

describe('connect', () => {
  it('waits for the check, takes the name from the Wolke and sends no extra rights', async () => {
    links = [];
    status = { success: true, canWrite: false, folderName: 'Aus der Wolke' };
    const { user } = renderFolders();
    await user.click(await screen.findByRole('button', { name: 'Ordner verbinden' }));
    const dialog = screen.getByRole('dialog', { name: 'Ordner verbinden' });
    const submit = within(dialog).getByRole('button', { name: 'Verbinden' });
    expect(submit).toBeDisabled();

    await user.type(within(dialog).getByLabelText('Freigabe-Link aus der Wolke'), 'kein Link');
    expect(await within(dialog).findByText(/kein Freigabe-Link/)).toBeInTheDocument();
    expect(submit).toBeDisabled();

    await user.clear(within(dialog).getByLabelText('Freigabe-Link aus der Wolke'));
    await user.type(within(dialog).getByLabelText('Freigabe-Link aus der Wolke'), urlOf('abc123'));
    await waitFor(() => expect(submit).toBeEnabled());
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Aus der Wolke');
    await user.click(submit);
    expect(await screen.findByRole('rowheader')).toHaveTextContent('Aus der Wolke');
    expect(sent('POST')[0].body).toEqual({ shareLink: urlOf('abc123'), label: 'Aus der Wolke' });
  });

  it('asks for the password of a protected folder and refuses a wrong one', async () => {
    links = [];
    status = { success: false, errorCode: 'password_required' };
    const { user } = renderFolders();
    await user.click(await screen.findByRole('button', { name: 'Ordner verbinden' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Freigabe-Link aus der Wolke'), urlOf('abc123'));
    expect(
      await within(dialog).findByText('Ordner gefunden. Er ist mit einem Passwort geschützt.')
    ).toBeInTheDocument();
    const submit = within(dialog).getByRole('button', { name: 'Verbinden' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Passwort'), 'falsch');
    await user.click(submit);
    expect(await within(dialog).findByText('Das Passwort stimmt nicht.')).toBeInTheDocument();
    expect(sent('POST')).toHaveLength(0);
  });
});

it('shares with several projects only on save', async () => {
  links = [link('a')];
  shared = { a: ['g1'] };
  const { user } = renderFolders();
  await user.click(await screen.findByRole('button', { name: 'Mit 1 Projekt geteilt: Projekt A' }));
  const dialog = screen.getByRole('dialog', { name: 'Mit Projekten teilen' });
  expect(within(dialog).getByRole('checkbox', { name: /Projekt A/ })).toBeChecked();
  await user.click(within(dialog).getByRole('checkbox', { name: /Projekt A/ }));
  await user.click(within(dialog).getByRole('checkbox', { name: /Projekt B/ }));
  expect(requests).toHaveLength(0);
  await user.click(within(dialog).getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Geteilt mit 1 Projekt')).toBeInTheDocument();
  expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
    'POST /auth/groups/g2/share',
    'DELETE /auth/groups/g1/share',
  ]);
});

it('loads files on demand, level by level, five at a time', async () => {
  links = [link('a')];
  const loaded: string[] = [];
  const file = (name: string) => ({
    name,
    path: name,
    isDirectory: false,
    fileExtension: '.jpg',
    isSupported: true,
    sizeFormatted: '1.5 MB',
  });
  server.use(
    http.get(`${API}/documents/wolke/browse/a`, ({ request }) => {
      const path = new URL(request.url).searchParams.get('path') ?? '';
      loaded.push(path);
      const folder = {
        ...file(path ? 'Unten' : 'Oben'),
        isDirectory: true,
        fileExtension: '',
        sizeFormatted: 'Unknown',
        itemCount: path ? 1 : 7,
      };
      const files = Array.from({ length: 6 }, (_, i) => file(`Bild ${i + 1}.jpg`));
      return HttpResponse.json({
        success: true,
        files: path === 'Oben/Unten' ? [] : [...files, folder],
      });
    })
  );
  const { user } = renderFolders();
  const arrow = await screen.findByRole('button', { name: 'Dateien in Ordner a' });
  expect(loaded).toEqual([]);

  await user.click(arrow);
  const root = await screen.findByRole('list', { name: 'Dateien in Ordner a' });
  expect(within(root).getAllByRole('listitem')).toHaveLength(5);
  expect(within(root).getAllByText('1,5 MB')).toHaveLength(4);
  await user.click(screen.getByRole('button', { name: 'Alle 7 anzeigen' }));
  expect(within(root).getAllByRole('listitem')).toHaveLength(7);

  await user.click(within(root).getByRole('button', { name: /^Oben\s*7 Einträge$/ }));
  await user.click(await within(root).findByRole('button', { name: /^Unten\s*1 Eintrag$/ }));
  expect(await screen.findByText('Dieser Ordner ist leer.')).toBeInTheDocument();
  expect(loaded).toEqual(['', 'Oben', 'Oben/Unten']);
});

describe('on a narrow screen', () => {
  beforeEach(() => {
    window.innerWidth = 390;
    links = [link('a', { mcp_enabled: true })];
    shared = { a: ['g1', 'g2'] };
  });

  it('is a list whose sheet holds all settings', async () => {
    const { user, baseElement } = renderFolders();
    expect(
      await screen.findByText('Nur lesen, auch für KI-Apps, in 2 Projekten')
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Einstellungen für Ordner a' });
    await user.click(trigger);
    const sheet = screen.getByRole('dialog', { name: 'Einstellungen für Ordner a' });
    expect(await axe(baseElement)).toHaveNoViolations();
    await user.click(within(sheet).getByRole('radio', { name: /Lesen und ablegen/ }));
    await waitFor(() => expect(sent('PUT')[0]?.body).toEqual({ write_enabled: true }));

    const name = within(sheet).getByRole('textbox', { name: 'Name des Ordners' });
    await user.clear(name);
    await user.type(name, 'Fotos');
    await user.click(within(sheet).getByRole('button', { name: 'Fertig' }));
    await waitFor(() => expect(sent('PUT')[1]?.body).toEqual({ label: 'Fotos' }));
    expect(
      await screen.findByText('Lesen und ablegen, auch für KI-Apps, in 2 Projekten')
    ).toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('opens the dialogs from the sheet', async () => {
    const { user } = renderFolders();
    await user.click(await screen.findByRole('button', { name: 'Einstellungen für Ordner a' }));
    await user.click(screen.getByRole('button', { name: 'Mit Projekten teilen' }));
    expect(screen.getByRole('dialog', { name: 'Mit Projekten teilen' })).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'Einstellungen für Ordner a' })
    ).not.toBeInTheDocument();
  });
});
