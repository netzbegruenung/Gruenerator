/**
 * E2E-Browser-Test für Computer-Use Phase 0 (K1) mit dem DEV-Simulator:
 *
 *   - Läuft nur mit `VITE_E2E_AUTH_BYPASS=true` (Web-Env).
 *   - `?computerUseSim=1` (nur localhost) aktiviert in `packages/chat` den
 *     Browser-Simulator: der Client meldet `browser_action` + `computerUse`-
 *     Block, führt client_tool-Interrupts lokal gegen den Testkalender aus
 *     und resumet mit `runId`/`clientToolTurnId`.
 *   - Die API wird über page.route gemockt (auf installApiFixtures aufgesetzt)
 *     und spielt den K1-Ablauf als SSE: stream → interrupt(observe) → resume →
 *     interrupt(click) → resume → finale Antwort mit neuer Überschrift.
 *   - Erwartet: die Chatnachricht endet mit „21.–27. Dezember 2026“, der
 *     Stream-Request trug `computerUse` + `clientTools: ['browser_action']`.
 */
import { expect, test, type Page, type Route } from '@playwright/test';

import { installApiFixtures } from './fixtures/apiFixtures.js';
import { dismissCookieBanner, preSeedCookieConsent } from './fixtures/pageHelpers.js';

test.skip(
  process.env.VITE_E2E_AUTH_BYPASS !== 'true',
  'Requires VITE_E2E_AUTH_BYPASS=true (web env)'
);

interface StreamBody {
  threadId?: string;
  computerUse?: { runId: string; targets: unknown[] };
  clientTools?: string[];
}

async function installComputerUseMock(page: Page, streamRequests: StreamBody[]): Promise<void> {
  const threads = new Map<string, unknown>();
  const phase = new Map<string, number>();
  let seq = 0;

  const fulfillSse = (route: Route, events: Array<[string, unknown]>) => {
    void route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
      body: events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''),
    });
  };
  const fulfillJson = (route: Route, code: number, obj: unknown) => {
    void route.fulfill({
      status: code,
      contentType: 'application/json',
      body: JSON.stringify(obj),
    });
  };

  // Nach installApiFixtures registrieren — page.route ist LIFO, diese Route
  // gewinnt gegen die Auffangregel. Prädikat statt Glob (siehe apiFixtures).
  await page.route(
    (url) =>
      url.pathname === '/api/chat-graph/stream' ||
      url.pathname === '/api/chat-graph/resume' ||
      url.pathname === '/api/chat-service/threads',
    (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const body =
        req.method() === 'POST'
          ? (JSON.parse(req.postData() || '{}') as Record<string, unknown>)
          : {};

      if (url.pathname === '/api/chat-graph/stream') {
        const b = body as unknown as StreamBody;
        streamRequests.push(b);
        const threadId = b.threadId ?? `t-mock-${++seq}`;
        if (b.computerUse) {
          const runId = b.computerUse.runId;
          phase.set(threadId, 0);
          fulfillSse(route, [
            [
              'interrupt',
              {
                interruptType: 'client_tool',
                toolName: 'browser_action',
                args: { runId, action: { action: 'observe', targetId: 'calendar' } },
                threadId,
                runId,
                clientToolTurnId: `${threadId}-pause-1`,
                toolCallId: 'step-1',
              },
            ],
            ['done', { threadId, interrupted: true }],
          ]);
        } else {
          fulfillSse(route, [
            ['text_delta', { text: 'Mock-Antwort ohne Computer-Use.' }],
            ['done', { threadId, interrupted: false }],
          ]);
        }
        return;
      }

      if (url.pathname === '/api/chat-graph/resume') {
        const b = body as unknown as {
          threadId: string;
          runId?: string;
          result?: { status?: string; snapshotId?: string; elements?: Array<{ text?: string }> };
        };
        const threadId = b.threadId;
        const runId = b.runId;
        const p = phase.get(threadId) ?? 0;
        if (p === 0) {
          phase.set(threadId, 1);
          fulfillSse(route, [
            [
              'interrupt',
              {
                interruptType: 'client_tool',
                toolName: 'browser_action',
                args: {
                  runId,
                  action: {
                    action: 'click',
                    targetId: 'calendar',
                    snapshotId: b.result?.snapshotId,
                    ref: 'e3',
                  },
                },
                threadId,
                runId,
                clientToolTurnId: `${threadId}-pause-2`,
                toolCallId: 'step-2',
              },
            ],
            ['done', { threadId, interrupted: true }],
          ]);
        } else {
          phase.set(threadId, 2);
          const heading = b.result?.elements?.[0]?.text ?? 'unbekannt';
          fulfillSse(route, [
            ['text_delta', { text: `Der Kalender zeigt jetzt den ${heading}.` }],
            ['done', { threadId, interrupted: false }],
          ]);
        }
        return;
      }

      if (url.pathname === '/api/chat-service/threads') {
        if (req.method() === 'POST') {
          const id = `t-mock-${++seq}`;
          const t = {
            id,
            title: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            is_temporary: false,
          };
          threads.set(id, t);
          fulfillJson(route, 201, { thread: t });
        } else {
          fulfillJson(route, 200, [...threads.values()]);
        }
        return;
      }
    }
  );
}

test('K1: Computer-Use-Sim — Kalender auf nächste Woche wechseln', async ({ page }) => {
  test.setTimeout(120_000);
  const streamRequests: StreamBody[] = [];

  await installApiFixtures(page);
  await installComputerUseMock(page, streamRequests);
  await preSeedCookieConsent(page);

  await page.goto('/chat?computerUseSim=1', { waitUntil: 'domcontentloaded' });
  await dismissCookieBanner(page);

  const composer = page.locator('textarea').first();
  await composer.waitFor({ state: 'visible', timeout: 60_000 });
  await composer.fill(
    'Wechsle im Kalender zur nächsten Woche und sag mir, welcher Zeitraum jetzt angezeigt wird.'
  );
  await page.getByLabel('Nachricht senden').first().click();

  // K1-Prüfkriterium: dieselbe Chatnachricht endet mit der neuen Überschrift.
  await expect(page.getByText('21.–27. Dezember 2026').first()).toBeVisible({ timeout: 60_000 });

  // Der Lauf wurde als Computer-Use gemeldet (clientTools + computerUse-Block).
  const withSim = streamRequests.find((b) => b.computerUse != null);
  expect(withSim, 'stream request trägt computerUse-Block').toBeTruthy();
  expect(withSim?.clientTools ?? []).toContain('browser_action');
});
