/**
 * Die Frage nach den Sharepics zur Qualitätskontrolle (Einwilligung nach
 * Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a DSGVO). Beide Antworten stehen
 * gleichwertig nebeneinander, nichts ist vorausgewählt; Schließen ohne Wahl
 * entscheidet nichts. Der Text muss zur Datenschutzerklärung passen
 * (Abschnitt `#sharepic-qualitaet`).
 */
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@gruenerator/ui';
import { useState } from 'react';

import { useAuthStore } from '../../stores/authStore';

import { useSharepicQualityPrompt } from './sharepicQualityPrompt';

export default function SharepicQualityConsentDialog() {
  const open = useSharepicQualityPrompt((s) => s.open);
  const close = useSharepicQualityPrompt((s) => s.close);
  const undecided = useAuthStore((s) => s.user != null && s.user.sharepic_quality_consent == null);
  const setConsent = useAuthStore((s) => s.setSharepicQualityConsent);
  const [saving, setSaving] = useState(false);

  const decide = (granted: boolean) => {
    setSaving(true);
    void setConsent(granted).finally(() => {
      setSaving(false);
      close();
    });
  };

  return (
    <Dialog open={open && undecided} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Dürfen wir Deine Sharepics anschauen?</DialogTitle>
        <DialogDescription asChild>
          <div className="space-y-3 text-sm text-foreground">
            <p>
              Damit der Grünerator bessere Sharepics macht, würden wir gern Kopien der Sharepics
              speichern, die Du im Chat erstellst. Ansehen können sie nur die Admins des
              Grünerators, ohne Deinen Namen.
            </p>
            <p>
              Sharepics mit Deinen eigenen Fotos oder mit Gesichtern speichern wir nicht. Die Kopien
              werden nach 90 Tagen gelöscht und nie zum KI-Training genutzt.
            </p>
            <p>
              Du kannst das jederzeit unter Einstellungen → Datenschutz ändern. Mehr steht in der{' '}
              <a href="/datenschutz#sharepic-qualitaet" className="underline">
                Datenschutzerklärung
              </a>
              .
            </p>
          </div>
        </DialogDescription>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={() => decide(false)}>
            Nein, danke
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={() => decide(true)}>
            Ja, erlauben
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
