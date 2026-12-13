/**
 * FriendsInsightsTab — filters (Land, Landesverband, Zeitraum) and the rates table.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, userEvent, waitFor } from '../../../test-utils';
import { FriendSharepicPreview } from '../components/FriendSharepicPreview';

import FriendsInsightsTab from './FriendsInsightsTab';

const { renderFriendSharepic } = vi.hoisted(() => ({ renderFriendSharepic: vi.fn() }));
vi.mock('../components/friendSharepicRender', () => ({ renderFriendSharepic }));

const URL = 'http://localhost/api/friends/insights';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  // Radix Select braucht Pointer-Capture, das jsdom nicht kennt.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
});

describe('FriendsInsightsTab', () => {
  it('renders filters and the rates table', async () => {
    server.use(
      http.get(URL, () =>
        HttpResponse.json({
          rows: [
            {
              kind: 'bund',
              topic: 'klima',
              suggestions: 20,
              people: 6,
              reacted: 10,
              rejected: 2,
              posted: 4,
            },
          ],
        })
      )
    );
    const { container } = renderWithProviders(<FriendsInsightsTab />);

    expect(screen.getByRole('combobox', { name: 'Land' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Landesverband' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Zeitraum' })).toBeInTheDocument();

    expect(await screen.findByRole('cell', { name: 'Klima & Umwelt' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '50 %' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '10 %' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '20 %' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Personen' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('explains an empty answer', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ rows: [] })));
    renderWithProviders(<FriendsInsightsTab />);
    expect(
      await screen.findByText('Noch zu wenig Daten — Zeilen erscheinen ab 5 Personen.')
    ).toBeInTheDocument();
  });

  it('sends landesverband=HE after choosing Hessen', async () => {
    const seen: string[] = [];
    server.use(
      http.get(URL, ({ request }) => {
        seen.push(new globalThis.URL(request.url).search);
        return HttpResponse.json({ rows: [] });
      })
    );
    renderWithProviders(<FriendsInsightsTab />);
    await screen.findByText(/Noch zu wenig Daten/);

    await userEvent.click(screen.getByRole('combobox', { name: 'Landesverband' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Hessen' }));

    await waitFor(() => expect(seen.some((q) => q.includes('landesverband=HE'))).toBe(true));
    expect(seen[0]).not.toContain('landesverband');
    expect(seen[0]).toContain('locale=de-DE');
  });

  describe('Sharepics tab', () => {
    const GALLERY = 'http://localhost/api/friends/sharepics';
    const TRENDS = 'http://localhost/api/friends/sharepics/trends';
    const item = (id: string, over: object = {}) => ({
      variantId: id,
      createdAt: '2026-12-10T10:00:00.000Z',
      kind: 'bund',
      topic: 'klima',
      landesverband: 'HE',
      locale: 'de-DE',
      stage: 2,
      variant: { id, canvasType: 'freeform', initialProps: {}, altText: `Text ${id}` },
      ...over,
    });

    beforeEach(() => {
      // Jede Karte gilt sofort als sichtbar.
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
          observe() {
            this.cb([{ isIntersecting: true }]);
          }
          unobserve() {}
          disconnect() {}
        }
      );
      renderFriendSharepic.mockReset().mockRejectedValue(new Error('kein Canvas'));
    });

    async function openTab() {
      server.use(http.get(URL, () => HttpResponse.json({ rows: [] })));
      renderWithProviders(<FriendsInsightsTab />);
      await userEvent.click(screen.getByRole('tab', { name: 'Sharepics' }));
    }

    it('shows the grid with date, topic, Landesverband and stage, and loads more by cursor', async () => {
      const cursors: (string | null)[] = [];
      server.use(
        http.get(GALLERY, ({ request }) => {
          const cursor = new globalThis.URL(request.url).searchParams.get('cursor');
          cursors.push(cursor);
          return HttpResponse.json(
            cursor
              ? { items: [item('b', { stage: 3 })], nextCursor: null }
              : { items: [item('a')], nextCursor: 'next-1' }
          );
        }),
        http.get(TRENDS, () => HttpResponse.json({ rows: [] }))
      );
      await openTab();

      expect(await screen.findByText('Text a')).toBeInTheDocument();
      expect(screen.getByText('genutzt')).toBeInTheDocument();
      expect(screen.getByText(/Klima & Umwelt/)).toBeInTheDocument();
      expect(screen.getByText(/Hessen/)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Mehr laden' }));
      expect(await screen.findByText('Text b')).toBeInTheDocument();
      expect(screen.getByText('gepostet')).toBeInTheDocument();
      expect(cursors).toEqual([null, 'next-1']);
      expect(screen.queryByRole('button', { name: 'Mehr laden' })).not.toBeInTheDocument();
    });

    it('says so when there are no sharepics yet', async () => {
      server.use(
        http.get(GALLERY, () => HttpResponse.json({ items: [], nextCursor: null })),
        http.get(TRENDS, () => HttpResponse.json({ rows: [] }))
      );
      await openTab();
      expect(await screen.findByText('Noch keine Sharepics.')).toBeInTheDocument();
    });

    it('shows the trend table and switches the dimension', async () => {
      const dims: (string | null)[] = [];
      server.use(
        http.get(GALLERY, () => HttpResponse.json({ items: [], nextCursor: null })),
        http.get(TRENDS, ({ request }) => {
          const dimension = new globalThis.URL(request.url).searchParams.get('dimension');
          dims.push(dimension);
          return HttpResponse.json({
            rows: [
              {
                week: '2026-12-07',
                value: dimension === 'format' ? 'story-portrait' : 'klima',
                drafts: 12,
                people: 6,
                reactionRate: 0.25,
              },
            ],
          });
        })
      );
      await openTab();
      expect(await screen.findByRole('cell', { name: 'Klima & Umwelt' })).toBeInTheDocument();
      expect(screen.getByRole('cell', { name: '25 %' })).toBeInTheDocument();
      expect(screen.getByRole('cell', { name: '12' })).toBeInTheDocument();

      await userEvent.click(screen.getByRole('combobox', { name: 'Trend nach' }));
      await userEvent.click(await screen.findByRole('option', { name: 'Größe' }));
      expect(await screen.findByRole('cell', { name: 'story-portrait' })).toBeInTheDocument();
      expect(dims).toEqual(['topic', 'format']);
    });

    it('renders the preview image when it is drawn and keeps the text card when it is not', async () => {
      renderFriendSharepic.mockImplementation(async (v: { id: string }) => {
        if (v.id === 'a') return 'data:image/png;base64,AAAA';
        throw new Error('kein Canvas');
      });
      server.use(
        http.get(GALLERY, () =>
          HttpResponse.json({ items: [item('a'), item('b')], nextCursor: null })
        ),
        http.get(TRENDS, () => HttpResponse.json({ rows: [] }))
      );
      await openTab();
      const img = await screen.findByRole('img', { name: 'Text a' });
      expect(img).toHaveAttribute('src', 'data:image/png;base64,AAAA');
      expect(await screen.findByText('Text b')).toBeInTheDocument();
    });

    it('labels placeholder trend values and explains an empty trend', async () => {
      server.use(
        http.get(GALLERY, () => HttpResponse.json({ items: [], nextCursor: null })),
        http.get(TRENDS, () =>
          HttpResponse.json({
            rows: [{ week: '2026-12-07', value: 'ohne', drafts: 8, people: 5, reactionRate: 0 }],
          })
        )
      );
      await openTab();
      expect(await screen.findByRole('cell', { name: 'Ohne Thema' })).toBeInTheDocument();
    });

    it('draws a preview once, even when the variant object is replaced', async () => {
      renderFriendSharepic.mockResolvedValue('data:image/png;base64,AAAA');
      const { rerender } = renderWithProviders(
        <FriendSharepicPreview
          variant={{ id: 'p1', canvasType: 'freeform', initialProps: {} }}
          fallback={null}
        />
      );
      await screen.findByRole('img');
      rerender(
        <FriendSharepicPreview
          variant={{ id: 'p1', canvasType: 'freeform', initialProps: {} }}
          fallback={null}
        />
      );
      await screen.findByRole('img');
      expect(renderFriendSharepic).toHaveBeenCalledTimes(1);
    });

    it('sends topic=klima after choosing the topic', async () => {
      const seen: string[] = [];
      server.use(
        http.get(GALLERY, ({ request }) => {
          seen.push(new globalThis.URL(request.url).search);
          return HttpResponse.json({ items: [], nextCursor: null });
        }),
        http.get(TRENDS, () => HttpResponse.json({ rows: [] }))
      );
      await openTab();
      await screen.findByText('Noch keine Sharepics.');
      await userEvent.click(screen.getByRole('combobox', { name: 'Thema' }));
      await userEvent.click(await screen.findByRole('option', { name: 'Klima & Umwelt' }));
      await waitFor(() => expect(seen.some((q) => q.includes('topic=klima'))).toBe(true));
      expect(seen[0]).not.toContain('topic');
    });
  });
});
