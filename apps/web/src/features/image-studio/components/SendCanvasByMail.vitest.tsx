import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { SendCanvasByMail } from './SendCanvasByMail';

import { server } from '@/test/msw-server';
import { axe, renderWithProviders } from '@/test-utils';

const CANVAS_ID = '5b0c7e7c-6d2f-4b8e-9a51-0c2f4f3b9d11';
const URL = 'http://localhost/api/sharepic-mail';

describe('SendCanvasByMail', () => {
  beforeAll(() => {
    setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  });

  it('asks for the canvas only — never a recipient — and names where it went', async () => {
    let received: unknown = null;
    server.use(
      http.post(URL, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json({ success: true, sentTo: 'anna@example.org', images: 3 });
      })
    );
    const { user, container } = renderWithProviders(<SendCanvasByMail canvasId={CANVAS_ID} />);
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'An mich senden' }));

    expect(await screen.findByText('3 Bilder an anna@example.org gesendet')).toBeInTheDocument();
    expect(received).toEqual({ source: 'canvas', canvasId: CANVAS_ID });
  });

  it('shows the server sentence on failure and its own on the rate limit', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json(
          { success: false, error: 'Der Bild-Dienst ist gerade ausgelastet.' },
          { status: 503 }
        )
      )
    );
    const { user } = renderWithProviders(<SendCanvasByMail canvasId={CANVAS_ID} />);
    await user.click(screen.getByRole('button', { name: 'An mich senden' }));
    expect(await screen.findByText('Der Bild-Dienst ist gerade ausgelastet.')).toBeInTheDocument();

    server.use(
      http.post(URL, () => HttpResponse.json({ error: 'Rate limit exceeded' }, { status: 429 }))
    );
    await user.click(screen.getByRole('button', { name: 'An mich senden' }));
    expect(await screen.findByText(/schon zehn Sharepics verschickt/)).toBeInTheDocument();
  });
});
