/**
 * Import never saves before the person confirms: pasted text goes through the
 * server preview, an own export is read locally (no preview call), duplicates
 * cannot be picked, and only the picked rows — with the kind the person set —
 * reach the import route. A failing preview says so; an empty one says that
 * nothing was found.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';

import MemoryImportDialog from './MemoryImportDialog';

import { axe, renderWithProviders, screen, waitFor, within } from '@/test-utils';

const PREVIEW = 'http://localhost/api/memory/import/preview';
const IMPORT = 'http://localhost/api/memory/import';
const FROM_CHATS = 'http://localhost/api/memory/import/from-chats';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
});

const EXISTING = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    kind: 'fakt' as const,
    text: 'Wohnt in Leipzig.',
    source: 'manual' as const,
    origin: 'manual' as const,
    created_at: '2026-08-12T10:00:00.000Z',
    updated_at: '2026-08-12T10:00:00.000Z',
  },
];

function renderDialog(onImported = vi.fn()) {
  const view = renderWithProviders(
    <MemoryImportDialog open onOpenChange={() => {}} existing={EXISTING} onImported={onImported} />
  );
  return { ...view, onImported };
}

describe('MemoryImportDialog', () => {
  it('previews pasted text, keeps duplicates out and imports the picked rows with their kind', async () => {
    let previewed: unknown = null;
    let imported: unknown = null;
    server.use(
      http.post(PREVIEW, async ({ request }) => {
        previewed = await request.json();
        return HttpResponse.json({
          candidates: [
            { kind: 'fakt', text: 'Wohnt in Leipzig.', status: 'duplicate' },
            { kind: 'fakt', text: 'Immer duzen.', status: 'new' },
            { kind: 'fakt', text: 'Arbeitet im Kreisverband.', status: 'new' },
          ],
          remaining: { entries: 59, chars: 7983 },
        });
      }),
      http.post(IMPORT, async ({ request }) => {
        imported = await request.json();
        return HttpResponse.json({ created: 1, skipped: [] });
      })
    );
    const { user, onImported, baseElement } = renderDialog();

    await user.type(
      screen.getByRole('textbox', { name: 'Text aus dem anderen Assistenten' }),
      'Meine Erinnerungen'
    );
    await user.click(screen.getByRole('button', { name: 'Vorschau' }));

    const duplicate = await screen.findByRole('checkbox', { name: /Wohnt in Leipzig/ });
    expect(previewed).toEqual({ text: 'Meine Erinnerungen' });
    expect(duplicate).toBeDisabled();
    expect(duplicate).not.toBeChecked();
    expect(screen.getByText('2 von 59 freien Einträgen ·', { exact: false })).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Art: Immer duzen.' })).getByRole('radio', {
        name: 'Anweisung',
      })
    );
    await user.click(screen.getByRole('checkbox', { name: 'Arbeitet im Kreisverband.' }));
    expect(await axe(baseElement)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Importieren' }));
    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(imported).toEqual({ entries: [{ kind: 'anweisung', text: 'Immer duzen.' }] });
  });

  it('shows the server message when the preview fails', async () => {
    server.use(
      http.post(PREVIEW, () =>
        HttpResponse.json(
          {
            message:
              'Der Text konnte gerade nicht ausgewertet werden. Versuch es gleich noch einmal.',
          },
          { status: 502 }
        )
      )
    );
    const { user } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: 'Text aus dem anderen Assistenten' }), 'x');
    await user.click(screen.getByRole('button', { name: 'Vorschau' }));

    expect(
      await screen.findByText(/Der Text konnte gerade nicht ausgewertet werden\./)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Importieren' })).not.toBeInTheDocument();
  });

  it('says that nothing was found when the preview is empty', async () => {
    server.use(
      http.post(PREVIEW, () =>
        HttpResponse.json({ candidates: [], remaining: { entries: 59, chars: 7983 } })
      )
    );
    const { user } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: 'Text aus dem anderen Assistenten' }), 'x');
    await user.click(screen.getByRole('button', { name: 'Vorschau' }));

    expect(await screen.findByText(/nichts gefunden/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Importieren' })).toBeDisabled();
  });

  it('reads an own export without a preview call, tolerating missing fields', async () => {
    const previewCall = vi.fn();
    server.use(http.post(PREVIEW, previewCall));
    const { user } = renderDialog();

    await user.click(screen.getByRole('radio', { name: 'Datei' }));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    // An older export: no `origin`, and an extra field nobody reads.
    const file = new File(
      [
        JSON.stringify({
          exportedAt: '2026-09-01T00:00:00.000Z',
          memories: [
            { kind: 'fakt', text: 'wohnt in leipzig.', source: 'manual' },
            { kind: 'anweisung', text: 'Kurze Sätze.', source: 'chat', extra: 1 },
          ],
        }),
      ],
      'gruenerator-erinnerungen.json',
      { type: 'application/json' }
    );
    await user.upload(input, file);

    expect(await screen.findByRole('checkbox', { name: 'Kurze Sätze.' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /wohnt in leipzig/ })).toBeDisabled();
    expect(previewCall).not.toHaveBeenCalled();
  });

  it('leaves project entries of an own export out and says how many', async () => {
    let imported: unknown = null;
    server.use(
      http.post(IMPORT, async ({ request }) => {
        imported = await request.json();
        return HttpResponse.json({ created: 1, skipped: [] });
      })
    );
    const { user } = renderDialog();

    await user.click(screen.getByRole('radio', { name: 'Datei' }));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    const groupId = '22222222-2222-4222-8222-222222222222';
    const file = new File(
      [
        JSON.stringify({
          exportedAt: '2026-12-01T00:00:00.000Z',
          memories: [
            { kind: 'anweisung', text: 'Kurze Sätze.', origin: 'manual', groupId: null },
            { kind: 'anweisung', text: 'Immer mit Hashtag #KV.', origin: 'manual', groupId },
            { kind: 'fakt', text: 'Leitet die AG Verkehr.', origin: 'auto', groupId },
          ],
        }),
      ],
      'gruenerator-erinnerungen.json',
      { type: 'application/json' }
    );
    await user.upload(input, file);

    expect(await screen.findByRole('checkbox', { name: 'Kurze Sätze.' })).toBeChecked();
    expect(screen.queryByText('Immer mit Hashtag #KV.')).not.toBeInTheDocument();
    expect(screen.queryByText('Leitet die AG Verkehr.')).not.toBeInTheDocument();
    expect(screen.getByText(/2 Projekt-Einträge wurden ausgelassen/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Importieren' }));
    await waitFor(() =>
      expect(imported).toEqual({ entries: [{ kind: 'anweisung', text: 'Kurze Sätze.' }] })
    );
  });

  it('rejects a file that is not an own export', async () => {
    const { user } = renderDialog();
    await user.click(screen.getByRole('radio', { name: 'Datei' }));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await user.upload(input, new File(['{"foo": 1}'], 'andere.json', { type: 'application/json' }));
    expect(await screen.findByText(/kein Export/)).toBeInTheDocument();
  });
});

describe('MemoryImportDialog — Aus meinen Chats', () => {
  async function openChats(user: ReturnType<typeof renderDialog>['user']) {
    await user.click(screen.getByRole('radio', { name: 'Aus meinen Chats' }));
    await user.click(screen.getByRole('button', { name: 'Chats durchsehen' }));
  }

  it('previews candidates from own chats and imports the picked ones', async () => {
    let imported: unknown = null;
    server.use(
      http.post(FROM_CHATS, () =>
        HttpResponse.json({
          candidates: [{ kind: 'fakt', text: 'Ich bin Sprecherin im KV Bonn.', status: 'new' }],
          remaining: { entries: 59, chars: 7983 },
          threadsRead: 12,
        })
      ),
      http.post(IMPORT, async ({ request }) => {
        imported = await request.json();
        return HttpResponse.json({ created: 1, skipped: [] });
      })
    );
    const { user, onImported, baseElement } = renderDialog();

    await user.click(screen.getByRole('radio', { name: 'Aus meinen Chats' }));
    expect(screen.getByText(/Gespeichert wird nur, was Du auswählst/)).toBeInTheDocument();
    expect(await axe(baseElement)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Chats durchsehen' }));

    expect(await screen.findByText('12 Chats gelesen')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Ich bin Sprecherin im KV Bonn.' })).toBeChecked();
    expect(await axe(baseElement)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Importieren' }));
    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(imported).toEqual({
      entries: [{ kind: 'fakt', text: 'Ich bin Sprecherin im KV Bonn.' }],
    });
  });

  it('says so when no chat holds typed text to learn from', async () => {
    server.use(
      http.post(FROM_CHATS, () =>
        HttpResponse.json({
          candidates: [],
          remaining: { entries: 60, chars: 8000 },
          threadsRead: 0,
        })
      )
    );
    const { user } = renderDialog();
    await openChats(user);
    expect(
      await screen.findByText(
        'In Deinen letzten Chats gibt es keine selbst getippten Nachrichten, aus denen sich etwas lernen lässt.'
      )
    ).toBeInTheDocument();
  });

  it('says so when the chats hold nothing durable', async () => {
    server.use(
      http.post(FROM_CHATS, () =>
        HttpResponse.json({
          candidates: [],
          remaining: { entries: 60, chars: 8000 },
          threadsRead: 1,
        })
      )
    );
    const { user } = renderDialog();
    await openChats(user);
    expect(await screen.findByText('1 Chat gelesen')).toBeInTheDocument();
    expect(
      screen.getByText('In Deinen letzten Chats steht nichts, was sich dauerhaft zu merken lohnt.')
    ).toBeInTheDocument();
  });

  it('shows the server message when the memory is switched off', async () => {
    server.use(
      http.post(FROM_CHATS, () =>
        HttpResponse.json({ message: 'Das Gedächtnis ist ausgeschaltet.' }, { status: 403 })
      )
    );
    const { user } = renderDialog();
    await openChats(user);
    expect(await screen.findByText('Das Gedächtnis ist ausgeschaltet.')).toBeInTheDocument();
  });
});
