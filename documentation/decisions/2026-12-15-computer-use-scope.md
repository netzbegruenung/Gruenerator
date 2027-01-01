# ADR 2026-12-15: „Computer bedienen“ neben `website_erkunden`

**Status:** angenommen, am 23.12.2026 auf die umgesetzte Fassung gebracht

## Kontext

`website_erkunden` lässt einen Browser auf dem Server öffentliche Websites bedienen. Seiten hinter einer Anmeldung erreicht er nicht. „Computer bedienen“ (`browser_action`) arbeitet deshalb auf dem Gerät: Die Desktop-App öffnet einen eigenen Tab im Chrome der Person, mit ihren Anmeldungen.

## Entscheidung

|                        | `website_erkunden`         | „Computer bedienen“ (`browser_action`)                                    |
| ---------------------- | -------------------------- | ------------------------------------------------------------------------- |
| Wo                     | Browser auf dem Server     | eigener Tab im Chrome der Person                                          |
| Konten                 | keine                      | die der Person                                                            |
| Freigabe               | URL-Prüfung, Stundenbudget | je Chat eingeschaltet; je Website und je Klick ein Dialog der Desktop-App |
| Was das Modell bekommt | Text der Seite             | höchstens 50 Elemente mit zusammen 8 KiB, nie Inhalte von Eingabefeldern  |
| Wann vorhanden         | immer                      | nur Desktop-App, solange der Schalter im Chat an ist                      |

1. **Die App spricht direkt mit Chrome** (Chrome DevTools Protocol, ab Chrome 144). Die Person erlaubt das einmal unter `chrome://inspect/#remote-debugging`, danach fragt Chrome bei jeder Verbindung nach. Verworfen: Browser MCP. Es braucht eine Erweiterung und einen mitgelieferten Node-Prozess je Plattform, und die erste Fassung damit hat nie eine Verbindung aufgebaut.
2. **Was erlaubt ist, entscheidet nur die App** (`apps/desktop/src-tauri/src/computer_use.rs`). Server und Modell schlagen Schritte vor. Links auf freigegebene Websites laufen ohne Rückfrage, jeder andere Klick fragt nach. Seitenaufrufe und Weiterleitungen prüft die App, bevor Chrome sie abschickt. Nennt der Chat selbst eine Adresse mit Parametern, zeigt sie der Dialog auch auf freigegebenen Websites.
3. **Ein Auftrag gehört zu einem Chat** und endet nach 12 Schritten, nach 10 Minuten, beim Stoppen der Antwort und beim Wechsel in einen anderen Chat.
4. **Gelesene Seiten werden nicht im Chatverlauf gespeichert.** Das Modell sieht sie im laufenden Zug. Dafür liegen sie, während ein Schritt aussteht, im befristeten Pausenzustand in Redis. In die Nachricht kommen nur Aktion und Status.
5. **Nie beide Browser in einem Zug:** Ist „Computer bedienen“ an, wird `website_erkunden` nicht montiert.
6. **Texte eingeben und andere Apps bedienen gibt es noch nicht.** Der erste Versuch dazu liegt auf `feat/desktop-computer-use-v2`.

`COMPUTER_USE_BROWSER=false` auf dem Server schaltet die Funktion für alle ab.
