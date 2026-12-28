/**
 * `site_form_anlegen` proposes before it creates. The input check is the real one of
 * `createFormatSite`; only the database behind it is stood in for.
 */
import { siteFormProposalSchema } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { awaitsCardClick } from '../services/awaitingConfirmation.js';

import type { PersonalToolCtx } from './personalDataTools.js';

const site = vi.hoisted(() => ({
  create: vi.fn(),
  precheck: vi.fn(),
  list: vi.fn(async () => []),
}));
vi.mock('../../../services/sites/siteService.js', () => ({
  createSiteFor: site.create,
  precheckSiteCreate: site.precheck,
  listSitesFor: site.list,
}));
vi.mock('../../../services/user/sitesEntitlement.js', () => ({
  isUserSitesEntitled: async () => true,
}));
vi.mock('../../../services/sites/siteImages.js', () => ({
  resolveSiteImage: async (_userId: string, ref: string) =>
    ref === 'mediathek:abc'
      ? { ok: true, url: '/api/share/abc/preview' }
      : { ok: false, message: 'Kein Bild gefunden' },
}));
const suggest = vi.hoisted(() => vi.fn(async () => [] as unknown[]));
vi.mock('../../../services/sites/siteFormSuggestions.js', () => ({ suggestFormFields: suggest }));
const profileName = vi.hoisted(() => vi.fn(async () => 'Änne Probe-Müller'));
vi.mock('../services/artifactGeneration.js', () => ({ resolveSharepicAuthorName: profileName }));
const store = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../services/pendingActionStore.js', () => ({ pendingActionStore: { store } }));

const { makeSiteFormCreateTool } = await import('./siteFormTool.js');

type Json = Record<string, any>;

const send = vi.fn();
let renders = true;

function ctx(over: Partial<PersonalToolCtx> = {}, stateOver: Json = {}): PersonalToolCtx {
  return {
    state: { agentConfig: { userId: 'u1' }, messages: [], ...stateOver },
    sse: {
      send,
      rendersConfirmAction: () => renders,
      acceptsAnotherConfirmCard: () => true,
    },
    threadId: 't1',
    sourceRegistry: { note: vi.fn() },
    ...over,
  } as unknown as PersonalToolCtx;
}

const run = (args: Json, context = ctx()) =>
  (makeSiteFormCreateTool(context).execute as (a: unknown, o: unknown) => Promise<Json>)(
    { form: 'card', adresse: 'anna', name: 'Anna', ...args },
    { toolCallId: 't', messages: [] }
  );

const card = (): Json => send.mock.calls.find(([type]) => type === 'confirm_action')![1];
const action = (): Json => (store.mock.calls[0] as unknown[])[0] as Json;

const suggestion = {
  id: 's1',
  field: 'telefon',
  value: '0170 1',
  origin: { kind: 'site', label: 'Anna' },
  preselected: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  renders = true;
  suggest.mockResolvedValue([]);
  site.precheck.mockResolvedValue(null);
  site.list.mockResolvedValue([]);
  site.create.mockResolvedValue({ ok: true, site: { subdomain: 'anna', site_title: 'Anna' } });
});

describe('site_form_anlegen without a chosen design', () => {
  it('shows a card with three designs and creates nothing', async () => {
    const result = await run({ funktion: 'Stadträtin', foto: 'mediathek:abc' });

    expect(site.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, status: 'wartet_auf_auswahl' });
    expect(result['note']).toContain('Nichts ist angelegt');
    expect(awaitsCardClick(result)).toBe(true);
    expect(card()).toMatchObject({ type: 'create_site_form', threadId: 't1' });
    const proposal = siteFormProposalSchema.parse(card()['siteForm']);
    expect(proposal).toEqual({
      kind: 'card',
      designs: ['karte', 'bild', 'plakat'],
      page: { name: 'Anna', tagline: 'Stadträtin', image: '/api/share/abc/preview' },
      suggestions: [],
    });
    expect(action()).toMatchObject({
      type: 'create_site_form',
      userId: 'u1',
      threadId: 't1',
      payload: { subdomain: 'anna', groupId: null, proposal },
    });
  });

  it('keeps the card for a day', async () => {
    await run({});

    expect(store).toHaveBeenCalledWith(expect.anything(), 24 * 60 * 60);
  });

  it('offers only the designs that can show what was given', async () => {
    await run({ kurztext: 'x'.repeat(100) });

    expect(card()['siteForm'].designs).toEqual(['karte', 'bild']);
  });

  it('passes findings and what is known to the suggestions', async () => {
    await run(
      { telefon: '0170 9', funde: [{ feld: 'email', wert: 'a@example.org', chat: 't9' }] },
      ctx({}, { project: { id: 'g1' } })
    );

    expect(suggest).toHaveBeenCalledWith({
      userId: 'u1',
      threadId: 't1',
      inProject: true,
      known: { name: 'Anna', phone: '0170 9' },
      findings: [{ field: 'email', value: 'a@example.org', threadId: 't9' }],
    });
    expect(action()['payload'].groupId).toBe('g1');
  });

  it('offers an address only for a card, a link page does not show one', async () => {
    const address = { ...suggestion, id: 's2', field: 'anschrift', value: 'Musterweg 1' };
    suggest.mockResolvedValue([suggestion, address]);

    await run({ form: 'links' });
    expect(card()['siteForm'].suggestions).toEqual([suggestion]);

    send.mockClear();
    await run({ form: 'card' });
    expect(card()['siteForm'].suggestions).toEqual([suggestion, address]);
  });

  it('keeps the article source of a link page', async () => {
    await run({ form: 'links', artikel_aus: undefined, links: [] });
    expect(card()['siteForm'].designs).toEqual(['klar', 'plakat', 'kacheln']);
    expect(action()['payload']).not.toHaveProperty('postsFrom');
  });

  it('previews the articles and leaves out the design that shows none', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    site.list.mockResolvedValue([
      { id, subdomain: 'blog', site_title: 'Blog', role: 'admin', group: null, has_posts: true },
    ] as never);

    await run({ form: 'links', artikel_aus: 'blog' });

    expect(card()['siteForm']).toMatchObject({
      designs: ['klar', 'plakat'],
      page: { postsFrom: id },
    });
  });
});

describe('site_form_anlegen with a chosen design', () => {
  it('creates at once when nothing is suggested', async () => {
    const result = await run({ design: 'plakat' });

    expect(site.create).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, adresse: 'anna', design: 'plakat' });
  });

  it('creates at once when only an unticked detail of another page is there', async () => {
    suggest.mockResolvedValue([
      { ...suggestion, preselected: false, origin: { kind: 'site', label: 'Jo Muster' } },
    ]);

    await run({ design: 'plakat' });

    expect(site.create).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it('shows the card with that design first when there is something to tick', async () => {
    suggest.mockResolvedValue([suggestion]);

    await run({ design: 'plakat' });

    expect(site.create).not.toHaveBeenCalled();
    expect(card()['siteForm'].designs).toEqual(['plakat', 'karte', 'bild']);
    expect(card()['siteForm'].suggestions).toEqual([suggestion]);
  });
});

describe('site_form_anlegen where no card can be drawn', () => {
  it('creates the standard design for a client that does not know the card', async () => {
    renders = false;

    const result = await run({});

    expect(result).toMatchObject({ ok: true, design: 'karte' });
    expect(site.create).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    expect(suggest).not.toHaveBeenCalled();
  });

  it('says which finds it left out when there is no card to tick them on', async () => {
    renders = false;

    const result = await run({ funde: [{ feld: 'telefon', wert: '0170 1', chat: 'c1' }] });

    expect(site.create.mock.calls[0]![1]).not.toHaveProperty('phone');
    expect(result['note']).toContain('Nicht übernommen: Funde aus früheren Chats (telefon)');
  });

  it('creates the standard design over MCP', async () => {
    const result = await run({}, ctx({ threadId: null }, { confirmMode: 'mcp' }));

    expect(result).toMatchObject({ ok: true, design: 'karte' });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('site_form_anlegen with invalid input', () => {
  it.each([
    ['a mail address', { email: 'keine' }, 'email'],
    ['a link', { form: 'links', links: [{ text: 'x', link: 'kein-link' }] }, 'links.0.link'],
    ['a short text that is too long', { kurztext: 'x'.repeat(200) }, 'intro'],
  ])('answers invalid for %s and shows no card', async (_what, args, path) => {
    const result = await run(args);

    expect(result['error']).toBe('invalid');
    expect(result['issues'].map((i: Json) => i.path)).toContain(path);
    expect(send).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
    expect(site.create).not.toHaveBeenCalled();
  });

  it('refuses a reserved address before the card', async () => {
    site.precheck.mockResolvedValue({
      ok: false,
      code: 'invalid_handle',
      message: 'Diese Adresse ist reserviert',
    });

    await expect(run({})).resolves.toEqual({ error: 'Diese Adresse ist reserviert' });
    expect(send).not.toHaveBeenCalled();
  });

  it('shows the card for an address that is taken: the click takes the next one', async () => {
    site.precheck.mockResolvedValue({ ok: false, code: 'taken', message: 'vergeben' });

    const result = await run({});

    expect(result['status']).toBe('wartet_auf_auswahl');
  });
});

describe('site_form_anlegen without a name', () => {
  it('takes the name of the account and builds the address from it', async () => {
    await run({ name: undefined, adresse: undefined });

    expect(action().payload.proposal.page.name).toBe('Änne Probe-Müller');
    expect(action().payload.subdomain).toBe('aenne-probe-mueller');
    expect(site.create).not.toHaveBeenCalled();
  });

  it('asks for the name when the account has none', async () => {
    profileName.mockResolvedValueOnce('');

    const answer = await run({ name: undefined, adresse: undefined });

    expect(answer).toMatchObject({ error: 'invalid', issues: [{ path: 'name' }] });
    expect(store).not.toHaveBeenCalled();
  });

  it('never replaces a name the person gave', async () => {
    await run({ name: 'Kim Beispiel', adresse: undefined });

    expect(action().payload.proposal.page.name).toBe('Kim Beispiel');
    expect(action().payload.subdomain).toBe('kim-beispiel');
    expect(profileName).not.toHaveBeenCalled();
  });
});
