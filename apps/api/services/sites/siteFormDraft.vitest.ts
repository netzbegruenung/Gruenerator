import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFromFormDraft, type SiteFormDraft } from './siteFormDraft.js';

const create = vi.hoisted(() => vi.fn());
vi.mock('./createFormatSite.js', () => ({ createFormatSite: create }));

const draft = (over: Partial<SiteFormDraft> = {}): SiteFormDraft => ({
  subdomain: 'anna',
  groupId: null,
  proposal: {
    kind: 'card',
    designs: ['karte', 'bild'],
    page: { name: 'Anna', phone: '0170 1', image: '/api/share/t/preview' },
    suggestions: [
      {
        id: 's1',
        field: 'email',
        value: 'anna@example.org',
        origin: { kind: 'site', label: 'Anna' },
        preselected: true,
      },
      {
        id: 's2',
        field: 'telefon',
        value: '0170 2',
        origin: { kind: 'chat', label: 'Alt' },
        preselected: false,
      },
    ],
  },
  ...over,
});

const ok = { ok: true, site: { subdomain: 'anna', site_title: 'Anna' } };
const taken = { ok: false, code: 'taken', message: 'Diese Adresse ist bereits vergeben' };

const addresses = () => create.mock.calls.map(([, input]) => input.subdomain);

beforeEach(() => {
  create.mockReset();
  create.mockResolvedValue(ok);
});

describe('createFromFormDraft', () => {
  it('creates the chosen design with the ticked suggestions', async () => {
    const result = await createFromFormDraft('u1', draft(), {
      design: 'bild',
      suggestionIds: ['s1', 's2'],
    });

    expect(result).toBe(ok);
    expect(create).toHaveBeenCalledWith('u1', {
      subdomain: 'anna',
      groupId: null,
      format: { kind: 'card', design: 'bild' },
      page: {
        name: 'Anna',
        // What the person said stays; the suggestion only fills what is empty.
        phone: '0170 1',
        email: 'anna@example.org',
        image: '/api/share/t/preview',
      },
    });
  });

  it('passes links, themes and the article source of a link page', async () => {
    await createFromFormDraft(
      'u1',
      draft({
        postsFrom: 'blog',
        proposal: {
          kind: 'links',
          designs: ['plakat'],
          page: {
            name: 'Anna',
            links: [{ title: 'Spenden', link: 'https://a.de' }],
            themes: [{ title: 'Rad', text: 'Mehr Wege' }],
            live: false,
          },
          suggestions: [],
        },
      }),
      { design: 'plakat', suggestionIds: [] }
    );

    expect(create.mock.calls[0]![1]).toMatchObject({
      format: { kind: 'links', design: 'plakat', live: false, postsFrom: 'blog' },
      page: {
        links: [{ title: 'Spenden', link: 'https://a.de' }],
        themes: [{ title: 'Rad', text: 'Mehr Wege' }],
      },
    });
  });

  it('refuses a design that was not offered', async () => {
    const result = await createFromFormDraft('u1', draft(), {
      design: 'plakat',
      suggestionIds: [],
    });

    expect(result).toMatchObject({ ok: false, code: 'invalid' });
    expect(create).not.toHaveBeenCalled();
  });

  it('takes the next free address when the one asked for is taken meanwhile', async () => {
    create.mockResolvedValueOnce(taken).mockResolvedValueOnce(taken);

    const result = await createFromFormDraft('u1', draft(), {
      design: 'karte',
      suggestionIds: [],
    });

    expect(result).toBe(ok);
    expect(addresses()).toEqual(['anna', 'anna-karte', 'anna-karte-2']);
  });

  it('gives up after five addresses', async () => {
    create.mockResolvedValue(taken);

    const result = await createFromFormDraft('u1', draft(), {
      design: 'karte',
      suggestionIds: [],
    });

    expect(result).toBe(taken);
    expect(addresses()).toHaveLength(5);
  });

  it('hands every other refusal through at once', async () => {
    const limit = { ok: false, code: 'limit', message: 'Du hast schon drei Seiten' };
    create.mockResolvedValue(limit);

    await expect(
      createFromFormDraft('u1', draft(), { design: 'karte', suggestionIds: [] })
    ).resolves.toBe(limit);
    expect(create).toHaveBeenCalledOnce();
  });
});
