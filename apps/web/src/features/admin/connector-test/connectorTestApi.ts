import { type ConnectorTestProvider } from '@gruenerator/contracts';
import { apiErrorFromResponse, getContractsClient } from '@gruenerator/shared/api';

/**
 * Alles ausser 200 wird zum Fehler mit der Server-Meldung und dem Status — ohne
 * Status hält `toastApiError` jede Ablehnung für unklassifiziert und meldet sie
 * an GlitchTip. Der Cast ist die Grenzstelle: TS verengt einen generischen
 * Union-Parameter nicht über `status`.
 */
export function unwrap<R extends { status: number; body: unknown }>(
  result: R
): Extract<R, { status: 200 }>['body'] {
  if (result.status === 200) return result.body as Extract<R, { status: 200 }>['body'];
  throw apiErrorFromResponse(result, `HTTP ${result.status}`);
}

/**
 * Öffnet das Popup synchron im Klick (sonst blockt der Browser es), holt dann den
 * Connect-Link und wartet, bis das Fenster zu ist.
 */
export async function connectInPopup(provider: ConnectorTestProvider): Promise<void> {
  await openConnectPopup(
    async () =>
      unwrap(await getContractsClient().connectorTest.connect({ params: { provider } })).connectLink
  );
}

/** Wie `connectInPopup`, aber mit beliebiger Quelle für den Link (Nutzer- statt Admin-Route). */
export async function openConnectPopup(fetchLink: () => Promise<string>): Promise<void> {
  const popup = window.open('', '_blank', 'width=600,height=720');
  if (!popup) throw new Error('Popup wurde blockiert.');
  try {
    popup.location.href = await fetchLink();
  } catch (err) {
    popup.close();
    throw err;
  }
  await new Promise<void>((resolve) => {
    const timer = window.setInterval(() => {
      if (popup.closed) {
        window.clearInterval(timer);
        resolve();
      }
    }, 500);
  });
}
