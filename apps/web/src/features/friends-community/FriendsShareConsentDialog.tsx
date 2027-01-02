/**
 * Die Frage, ob jemand mit der Friends-Community teilt (Einwilligung nach
 * Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a DSGVO). Beide Antworten stehen
 * gleichwertig nebeneinander, nichts ist vorausgewählt; Schließen ohne Wahl
 * entscheidet nichts. Der Text muss zur Datenschutzerklärung passen
 * (Abschnitt `#friends-community`).
 */
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@gruenerator/ui';
import { useState } from 'react';

import { useAuthStore } from '../../stores/authStore';

import { useFriendsSharePrompt } from './friendsSharePrompt';

export default function FriendsShareConsentDialog() {
  const open = useFriendsSharePrompt((s) => s.open);
  const close = useFriendsSharePrompt((s) => s.close);
  const undecided = useAuthStore((s) => s.user != null && s.user.friends_share_consent == null);
  const setConsent = useAuthStore((s) => s.setFriendsShareConsent);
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
        <DialogTitle>Möchtest Du mit der Friends-Community teilen?</DialogTitle>
        <DialogDescription asChild>
          <div className="space-y-3 text-sm text-foreground">
            <p>
              Wenn Du zustimmst, speichern wir ab jetzt Kopien der Sharepics, die Du im Chat
              erstellst, und der Social-Media-Texte, die Du aus dem Chat kopierst. Soli soll daraus
              allgemein lernen und Trends erkennen, gibt Deine Texte und Details aber nicht an
              andere weiter.
            </p>
            <p>
              Ansehen können die Kopien nur die Admins des Grünerators, ohne Angabe, von wem sie
              stammen. Steht ein Name im Text oder Sharepic selbst, ist er zu lesen.
            </p>
            <p>
              Sharepics mit Deinen eigenen Fotos oder mit Gesichtern und Texte mit Mailadressen oder
              Telefonnummern speichern wir nicht. Die Kopien werden nach 90 Tagen gelöscht und nie
              zum KI-Training genutzt.
            </p>
            <p>
              Du kannst das jederzeit unter Einstellungen → Friends ändern; dann löschen wir alle
              Kopien. Mehr dazu steht in der{' '}
              <a href="/datenschutz#friends-community" className="underline">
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
