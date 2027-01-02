import { afterEach, describe, expect, it, vi } from 'vitest';

const PARTY =
  /gr(ü|ue)nerator|bündnis\s*90|\bdie grünen\b|\bgrüne[nrms]?\b|gr&uuml;ne|landesverb|sonnenblume|antragsgrün|wolke|gruenerator\.eu|#005538|#316049/i;

async function templatesFor(product: 'gruenerator' | 'greendesk') {
  vi.stubEnv('PRODUCT', product);
  vi.stubEnv('PRIMARY_DOMAIN', product === 'greendesk' ? 'desk.example' : 'gruenerator.eu');
  vi.resetModules();
  return import('./templates.js');
}

type Templates = Awaited<ReturnType<typeof templatesFor>>;

const URL_UNDER_TEST = 'https://desk.example/x';

const MAILS: [string, (t: Templates) => { html: string; text: string }][] = [
  [
    'Einladung',
    (t) =>
      t.renderGroupInviteTemplate({
        groupName: 'Sommerfest',
        inviterName: 'Anna',
        joinUrl: URL_UNDER_TEST,
      }),
  ],
  [
    'Benachrichtigung',
    (t) =>
      t.renderGenericNotificationTemplate({
        recipientName: 'Ben',
        title: 'Neue Antwort',
        body: 'Anna hat geantwortet.',
        actionUrl: URL_UNDER_TEST,
      }),
  ],
  [
    'Dokument geteilt',
    (t) =>
      t.renderDocumentShareTemplate({
        recipientName: 'Ben',
        senderName: 'Anna',
        documentTitle: 'Protokoll',
        documentUrl: URL_UNDER_TEST,
        permissionLevel: 'editor',
      }),
  ],
  [
    'Dokument-Benachrichtigung',
    (t) =>
      t.renderDocumentNotificationTemplate({ title: 'Zugriff geändert', docTitle: 'Protokoll' }),
  ],
  [
    'Mail-Eingang-Absender',
    (t) => t.renderMailInboxConfirmTemplate({ confirmUrl: URL_UNDER_TEST }),
  ],
  [
    'Aufgabe',
    (t) => t.renderBoardNotificationTemplate({ title: 'Neue Aufgabe', cardTitle: 'Raum buchen' }),
  ],
];

// The first import of the templates is cold and slower than the default timeout.
describe('mails per product', { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each(MAILS)('%s is party-free for Greendesk', async (_name, render) => {
    const { html, text } = render(await templatesFor('greendesk'));
    expect(html).not.toMatch(PARTY);
    expect(text).not.toMatch(PARTY);
    expect(html).not.toContain('<img');
    expect(text).toContain('Greendesk — KI-Werkzeuge für Vereine und Verbände');
  });

  it('keeps the Grünerator header and footer', async () => {
    const { html, text } = MAILS[0]![1](await templatesFor('gruenerator'));
    expect(html).toContain(
      '<img src="https://gruenerator.eu/images/gruenerator_logo_gruen.svg" alt="Grünerator" width="180"'
    );
    expect(html).toContain('Grünerator &mdash; KI-Werkzeuge f&uuml;r Gr&uuml;ne</p>');
    expect(text).toContain('Grünerator — KI-Werkzeuge für Grüne');
  });
});
