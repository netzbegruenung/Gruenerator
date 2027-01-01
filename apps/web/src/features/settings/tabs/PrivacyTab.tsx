/**
 * Datenschutz: die beiden Einwilligungen, die der Grünerator einholt.
 *
 * Die Datenschutzerklärung sagt beides ausdrücklich zu — die Umami-Einwilligung
 * sei „über die Datenschutz-Einstellungen der Plattform" widerrufbar, die
 * Art.-9-Einwilligung „jederzeit mit Wirkung für die Zukunft". Vorher gab es
 * dafür nur den Weg über die Browser-Einstellungen (localStorage-Eintrag
 * löschen), was die Zusage nicht einlöst.
 *
 * Die beiden Barrierefreiheits-Schalter (zuvor eigener Reiter, dann untere
 * Hälfte dieses Bereichs) stehen seit 17.11.2026 als „Bedienungshilfen" in
 * Allgemein.
 *
 * „Deine Daten" (nach dem Vorbild von claude.ai): Export als ZIP, die
 * Freigaben und die Chat-Anhänge je als eigene Ansicht im Bereich, dazu die
 * Sprünge ins Gedächtnis und in den Konto-Bereich (Papierkorb, Konto löschen),
 * die dort bleiben, wo sie gebaut sind.
 */

import { getContractsClient } from '@gruenerator/shared/api';
import { Button, ConfirmDialogProvider, Switch, toast } from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useRef, useState, useSyncExternalStore } from 'react';

import SettingsRow from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import { useSettingsDialogStore } from '../settingsDialogStore';

import SharedContentView from './privacy/SharedContentView';
import UploadedFilesView from './privacy/UploadedFilesView';

import { useAuthStore } from '@/stores/authStore';
import { downloadBlob } from '@/utils/downloadFile';
import { isDesktopApp } from '@/utils/platform';

/** Die Ansichten hinter „Verwalten". */
type PrivacyView = 'geteilt' | 'dateien';

/**
 * Der Export kommt als Blob, auch eine Absage (413 zu groß, 429 Limiter):
 * deren Satz steht als JSON im Blob.
 */
async function exportData(): Promise<void> {
  const res = await getContractsClient().privacy.exportData();
  if (res.status === 200) {
    await downloadBlob(
      res.body as Blob,
      `gruenerator-daten-${new Date().toISOString().slice(0, 10)}.zip`
    );
    return;
  }
  let message = 'Der Export ist fehlgeschlagen.';
  try {
    const raw: unknown = res.body instanceof Blob ? JSON.parse(await res.body.text()) : res.body;
    if (raw && typeof raw === 'object' && 'message' in raw && typeof raw.message === 'string') {
      message = raw.message;
    }
  } catch {
    // keep the generic sentence
  }
  throw new Error(message);
}

const ANALYTICS_CONSENT_KEY = 'analyticsConsent';

/**
 * Der Umami-Ladepfad liegt in `index.html` und liest denselben Schlüssel vor dem
 * ersten Paint; deshalb bleibt der localStorage die Quelle der Wahrheit und
 * diese Zeile spiegelt ihn nur. `window.grant/revokeAnalyticsConsent` laden
 * bzw. entfernen das Skript per Reload — genau das, was der Widerruf braucht.
 */
function subscribeToAnalyticsConsent(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

function readAnalyticsConsent(): boolean {
  try {
    return localStorage.getItem(ANALYTICS_CONSENT_KEY) === 'true';
  } catch {
    return false;
  }
}

const PrivacyTab = () => {
  const analyticsConsent = useSyncExternalStore(
    subscribeToAnalyticsConsent,
    readAnalyticsConsent,
    () => false
  );

  const aiConsentAt = useAuthStore((s) => s.user?.ai_consent_at ?? null);
  const setAiConsent = useAuthStore((s) => s.setAiConsent);
  const sharepicQualityConsent = useAuthStore((s) => s.user?.sharepic_quality_consent === true);
  const setSharepicQualityConsent = useAuthStore((s) => s.setSharepicQualityConsent);

  const [view, setView] = useState<PrivacyView | null>(null);
  const manageButtons = useRef<Partial<Record<PrivacyView, HTMLButtonElement | null>>>({});
  const closeView = () => {
    const from = view;
    setView(null);
    // Nach dem Zurück steht der Fokus wieder auf dem Knopf, der die Ansicht öffnete.
    if (from) requestAnimationFrame(() => manageButtons.current[from]?.focus());
  };

  const exportMutation = useMutation({
    mutationFn: exportData,
    onError: (error) => toast.error(error.message),
  });

  const toggleAnalytics = (checked: boolean) => {
    if (checked) window.grantAnalyticsConsent?.();
    else window.revokeAnalyticsConsent?.();
  };

  if (view) {
    // Without a provider useConfirm falls back to window.confirm, which blocks the page.
    return (
      <ConfirmDialogProvider>
        {view === 'geteilt' ? (
          <SharedContentView onBack={closeView} />
        ) : (
          <UploadedFilesView onBack={closeView} />
        )}
      </ConfirmDialogProvider>
    );
  }

  const manageButton = (target: PrivacyView) => (
    <Button
      variant="outline"
      ref={(el) => {
        manageButtons.current[target] = el;
      }}
      onClick={() => setView(target)}
    >
      Verwalten
    </Button>
  );

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title="Einwilligungen">
        {/* Die Desktop-App lädt Umami nie (index.html), der Schalter wäre ohne Wirkung. */}
        {!isDesktopApp() && (
          <SettingsRow id="datenschutz.reichweitenmessung">
            <Switch
              checked={analyticsConsent}
              onCheckedChange={toggleAnalytics}
              aria-label="Reichweitenmessung mit Umami erlauben"
            />
          </SettingsRow>
        )}

        <SettingsRow id="datenschutz.ki-einwilligung">
          <Switch
            checked={aiConsentAt != null}
            onCheckedChange={(checked) => void setAiConsent(checked)}
            aria-label="Einwilligung in die Verarbeitung besonderer Kategorien"
          />
        </SettingsRow>

        <div className="py-4 text-xs text-grey-500 dark:text-grey-400">
          {aiConsentAt != null && (
            <p className="m-0 mb-2">
              Einwilligung erteilt am{' '}
              {new Date(aiConsentAt).toLocaleDateString('de-DE', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })}
              .
            </p>
          )}
          <p className="m-0">
            Ohne diese Einwilligung kannst du die KI-Funktionen nicht nutzen: nimmst du sie zurück,
            steht sofort wieder die Einwilligungsabfrage da — dort kannst du erneut einwilligen oder
            dich abmelden. Was wir verarbeiten, steht in der{' '}
            <a href="/datenschutz" className="underline">
              Datenschutzerklärung
            </a>
            .
          </p>
        </div>

        {/* Die ältere Einwilligung: nur noch zum Widerrufen, neu gilt `friends.community`. */}
        {sharepicQualityConsent && (
          <SettingsRow id="datenschutz.sharepic-qualitaet">
            <Switch
              checked={sharepicQualityConsent}
              onCheckedChange={(checked) =>
                void setSharepicQualityConsent(checked).then((ok) => {
                  if (ok && !checked) toast.success('Alle gespeicherten Kopien sind gelöscht.');
                })
              }
              aria-label="Sharepics zur Qualitätskontrolle speichern"
            />
          </SettingsRow>
        )}
      </SettingsSection>

      <SettingsSection title="Deine Daten">
        <SettingsRow id="datenschutz.export">
          <Button
            variant="outline"
            disabled={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
          >
            <Download aria-hidden="true" className="mr-xs h-4 w-4" />
            {exportMutation.isPending ? 'Wird erstellt …' : 'Exportieren'}
          </Button>
        </SettingsRow>
        <SettingsRow id="datenschutz.geteilt">{manageButton('geteilt')}</SettingsRow>
        <SettingsRow id="datenschutz.dateien">{manageButton('dateien')}</SettingsRow>
        <SettingsRow id="datenschutz.gedaechtnis">
          <Button
            variant="outline"
            onClick={() => useSettingsDialogStore.getState().setTab('erinnerungen')}
          >
            Verwalten
          </Button>
        </SettingsRow>
        <SettingsRow id="datenschutz.konto">
          <Button
            variant="outline"
            onClick={() => useSettingsDialogStore.getState().setTab('konto')}
          >
            Zum Konto
          </Button>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
};

export default PrivacyTab;
