/**
 * „Computer bedienen“ im Chat, ohne Tauri und ohne API: `invoke` und der Stream
 * sind gespielt. Geprüft wird das Stück dazwischen: Schalter → Auftrag im
 * Request → ein Schritt je Unterbrechung → Antwort in derselben Nachricht.
 * Den echten Klick in Chrome prüfen die Rust-Tests (`computer_use/tests.rs`).
 */
import { expect, test, type Page, type Route } from '@playwright/test';

import { installApiFixtures } from './fixtures/apiFixtures.js';
import { dismissCookieBanner, preSeedCookieConsent } from './fixtures/pageHelpers.js';

// Ohne TAURI_ENV_PLATFORM ersetzt Vite `@tauri-apps/*` durch Attrappen.
test.skip(
  process.env.VITE_E2E_AUTH_BYPASS !== 'true' || !process.env.TAURI_ENV_PLATFORM,
  'Requires VITE_E2E_AUTH_BYPASS=true and TAURI_ENV_PLATFORM=desktop (test and dev server)'
);

const THREAD_ID = 'e6f5c656-2abb-40d9-8592-6e437e274b70';

type Body = Record<string, unknown>;
type Call = [command: string, args: Body];

/** Die Desktop-App: ein Kalender, dessen Knopf „Nächste Woche“ die Überschrift wechselt. */
async function installDesktopApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('gruenerator_desktop_first_run_completed', 'true');
    localStorage.setItem('gruenerator_desktop_version', '1.0.0');
    const calls: unknown[] = [];
    let heading = '14.–20. Dezember 2026';
    const invoke = async (command: string, args: { action?: { action: string } } = {}) => {
      // Der leere Schlüsselspeicher antwortet mit [Wert, vorhanden].
      if (command === 'plugin:store|get') return [null, false];
      if (!command.startsWith('computer_use_')) return null;
      calls.push([command, args]);
      if (command === 'computer_use_start') return 'run-1';
      if (command !== 'computer_use_action') return null;
      if (args.action?.action === 'click') heading = '21.–27. Dezember 2026';
      return {
        status: 'observed',
        snapshotId: `s${calls.length}`,
        elements: [
          { ref: 'e1', role: 'heading', text: heading },
          { ref: 'e2', role: 'button', text: 'Nächste Woche' },
        ],
      };
    };
    Object.assign(window, {
      __TAURI__: {},
      __TAURI_INTERNALS__: { invoke, transformCallback: () => 0, metadata: {} },
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __computerUseCalls: calls,
    });
  });
}

const nativeCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __computerUseCalls: Call[] }).__computerUseCalls);

async function installChat(page: Page, requests: Body[]): Promise<void> {
  const reply = (route: Route, events: Array<[string, Body]>) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''),
    });
  const step = (threadId: unknown, n: number, action: Body): Array<[string, Body]> => [
    [
      'interrupt',
      {
        interruptType: 'client_tool',
        toolName: 'browser_action',
        args: { runId: 'run-1', action },
        threadId,
        clientToolTurnId: `pause-${n}`,
        toolCallId: `call-${n}`,
      },
    ],
    ['done', { threadId, interrupted: true }],
  ];

  await page.route(
    (url) => url.pathname === '/api/chat-service/threads',
    (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      return route.fulfill({
        status: 201,
        json: { id: THREAD_ID, title: null, slugSuffix: 'PEg8qK' },
      });
    }
  );
  await page.route(
    (url) => url.pathname === '/api/chat-service/summarize',
    (route) => route.fulfill({ json: { compactionState: { summary: null } } })
  );
  await page.route(
    (url) => /^\/api\/chat-graph\/(stream|resume)$/.test(url.pathname),
    async (route) => {
      const body = route.request().postDataJSON() as Body;
      requests.push(body);
      const threadId = body.threadId ?? THREAD_ID;
      const result = body.result as { snapshotId: string; elements: { text: string }[] } | null;
      if (!result) return reply(route, step(threadId, 1, { action: 'observe' }));
      if (body.clientToolTurnId === 'pause-1') {
        const click = { action: 'click', snapshotId: result.snapshotId, ref: 'e2' };
        return reply(route, step(threadId, 2, click));
      }
      const text = `Der Kalender zeigt jetzt den ${result.elements[0]?.text}.`;
      return reply(route, [
        ['text_delta', { text }],
        ['done', { threadId, interrupted: false }],
      ]);
    }
  );
}

test('bedient Chrome erst nach dem Einschalten, Schritt für Schritt', async ({ page }) => {
  const requests: Body[] = [];
  await installApiFixtures(page);
  await installChat(page, requests);
  await installDesktopApp(page);
  await preSeedCookieConsent(page);
  await page.goto('/chat', { waitUntil: 'domcontentloaded' });
  await dismissCookieBanner(page);

  await page.getByRole('button', { name: 'Computer bedienen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Computer bedienen beenden' })).toBeVisible();

  await page.locator('textarea').first().fill('Wechsle im Kalender zur nächsten Woche.');
  await page.getByLabel('Nachricht senden').first().click();
  await expect(page.getByText('Der Kalender zeigt jetzt den 21.–27. Dezember 2026.')).toBeVisible();

  expect(requests[0]).toMatchObject({ computerUse: { version: 1, runId: 'run-1' } });
  expect(requests[0]?.clientTools).toContain('browser_action');
  expect(requests.slice(1).map((r) => r.clientToolTurnId)).toEqual(['pause-1', 'pause-2']);

  await page.getByRole('button', { name: 'Computer bedienen beenden' }).click();
  expect(await nativeCalls(page)).toEqual([
    ['computer_use_start', expect.anything()],
    ['computer_use_action', expect.objectContaining({ runId: 'run-1', toolCallId: 'call-1' })],
    ['computer_use_action', expect.objectContaining({ runId: 'run-1', toolCallId: 'call-2' })],
    ['computer_use_stop', { runId: 'run-1' }],
  ]);
});
