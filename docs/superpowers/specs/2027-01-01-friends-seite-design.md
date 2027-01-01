# Friends: Umbau der Seite „Briefing“ und Öffnung für alle

**Stand:** 01.01.2027 · gelesen gegen `master` @ `977ff08f8e` · Entwurf: https://claude.ai/artifact/K9717K661XDaRtiF34DFiY, Variante C2 „Friends in 3D“ (`project/Klassisch.dc.html`, `Groala3D.dc.html`, `Soli3D.dc.html`, `friends.css`)

**Freigegeben** von Moritz am 01.01.2027, einschließlich Pfad `/friends`, der 14-Tage-Regel für Soli und der Link-Beschriftung „Zu den Friends“.

## Ziel

Die Seite „Briefing“ wird zu „Grünerator Friends“: oben Groala und Soli mit ihren wichtigsten Einstellungen, darunter die sechs Karten zur Lage des Tages. Groala und Soli werden für alle Angemeldeten geöffnet.

**Nicht Teil davon:** native App, neue Einstellungen, neue Friends, der Avatar-Friend („Dein Friend“), die Varianten A und B.

## Ansätze

| Ansatz | Abwägung |
|---|---|
| **Seite umbauen und Friends für alle öffnen** (gewählt von Moritz) | Eine Seite, kein Sonderfall. Die Öffnung bringt Last und Kosten mit |
| Neue Seite nur für Personen mit Friends | Kleineres Risiko, aber zwei Fassungen derselben Seite |
| Eigene Seite neben „Briefing“ | Die sechs Karten gäbe es doppelt |

## Öffnung für alle

`FRIEND_ACCESS` (`apps/api/services/friends/friendAccess.ts`) steht für beide auf `'alle'`. Routen, Chat und Takt lesen dort. Auswertungen und `force` bleiben bei Instanz-Admins, das prüft der Router schon getrennt. Greendesk bleibt ohne Friends: Weder `/api/friends` noch der Job `friend` stehen auf seiner Liste.

Was sich dadurch für alle ändert:

- **Groala bleibt Opt-in.** Ohne Einstellung gilt der alte Briefing-Schalter im Profil. Wer ihn schon an hat, bekommt ab dem Deploy das Tagesbriefing in Groalas Chat.
- **Soli steht ohne Einstellung auf „an“, läuft aber erst, wenn es seinen Chat gibt.** Die Kachel würde sonst „an“ zeigen, obwohl nichts passiert. Regel: Soli gilt als eingeschaltet, wenn `proactive` an ist **und** der Chat existiert. Das rechnet der Server aus, damit Kachel, Dialog und App dasselbe zeigen. Einschalten legt den Chat an; das macht der Server in `saveFriendSettings`, damit es auch aus Dialog und Chat stimmt.
- **Soli verstummt nach 14 Tagen**, in denen die Person nichts schreibt, auch wenn sie seine Nachrichten liest. Bei Groala zählt schon das Öffnen. Öffnen zählt auch bei Soli, sonst steht der Schalter auf „an“ und es kommt nichts. Aus demselben Grund zählt auch das Ändern einer Einstellung: Wer Soli nach Monaten wieder einschaltet, hat einen alten Chat.
- **Solis Warteschlange** nimmt höchstens 25 Personen je 10 Minuten, nacheinander, von 8 bis 20 Uhr. Das sind höchstens rund 1.800 Läufe am Tag, und nur, wenn einer im Schnitt unter 24 Sekunden bleibt. Die echte Dauer ist nicht gemessen. Sie wird vor dem Deploy gemessen, danach werden `batch` und `concurrency` gesetzt.
- **Groalas Warteschlange** ist auf 1.000 Briefings in 30 Minuten ausgelegt. Das Messskript (`measureBriefingThroughput.ts`) läuft vor dem Deploy noch einmal.
- **Modellkosten** steigen mit der Nutzung: ein Lauf je Person und Tag, bei Soli auf Wunsch mit Sharepic. Nach dem Deploy eine Woche lang die Nutzungsfeatures `friends` (Soli) und `briefing` (Groala) beobachten.
- **Ausgelieferte Apps** zeigen Soli und Groala danach ebenfalls allen; ältere Fassungen nur Soli.
- **Datenschutzerklärung:** Kalender und Google Drive sind beschrieben. Zu prüfen ist, ob Boards, Wolke-Ordner und Solis Signale ausreichend vorkommen. Den Text gibt Moritz frei.

**Zurücknehmen:** `FRIEND_ACCESS` auf `'admins'` und API deployen. Die Seite zeigt dann die Karten ohne Kacheln.

## Die Seite

**Pfad:** `/friends`. `/briefing` leitet dauerhaft dorthin weiter und behält `?karte=`, `?land=` und `?locale=`; die älteren Monitor-Pfade zeigen direkt auf das neue Ziel. Die Id `briefing` in den Favoriten bleibt (F1).

- **Kopf:** „Grünerator Friends“ mit gezeichneter Unterstreichung, rechts der Schalter Hell/Dunkel über den vorhandenen Hook `useDarkMode`. Leitsatz und Stand-Zeile entfallen.
- **Farben:** `.dashboard-neutral` (Eukalyptus) statt Magenta. Werte nur aus `dashboardTokens.css`, keine Kopie aus dem Entwurf.
- **Kacheln:** Groala links, Soli rechts, unter 760 px untereinander. Figur, Name, Satz, Schalter, „Mehr“.
- **„Mehr“** öffnet drei Bereiche, je Kachel höchstens einer offen:
  - Groala: Wann · Was drin steht · Ton und Zustellung
  - Soli: Wann · Worum es geht · Ton und Zustellung
  - unten „Chat öffnen“ und „Alle Einstellungen“ (öffnet den bestehenden Dialog)
- **Ausgeschaltet:** Figur schläft, Bereiche gedimmt außer „Ton und Zustellung“, aber weiter bedienbar. Nach fünf Fehlschlägen (`pausedReason: 'failures'`) steht „Pausiert“ mit Grund in der Kachel; der Entwurf kennt diesen Zustand nicht.
- **Karten:** dieselben sechs wie heute, Meldungen eingeklappt zwei, offen bis zehn. Österreich weiter ohne „Landesverbände“.
- **Länderansicht** `?land=` bleibt ohne Kacheln, wie sie ist.
- **Laden und Ausfall:** Die Kacheln halten ihren Platz frei. Fällt `/api/friends` aus, bleiben die Karten nutzbar und statt der Kacheln steht ein Hinweis mit „Nochmal versuchen“.

Gespeichert wird über `useFriendSettings`, denselben Hook wie im Dialog.

## Übergabe an den Chat

„Groala dazu fragen“ (Themen, Heute wichtig, Über die Grünen, Landesverbände) und „Mit Soli posten“ (Keywords, X-Trends) öffnen den Chat des Friends mit einem Entwurf im Eingabefeld. Gesendet wird nichts.

`pendingDraft` reicht dafür nicht: `AutoMessageSender` wechselt damit immer in einen **neuen** Chat. Genutzt werden die Entwürfe, die der Chat ohnehin je Thread speichert (`composerDrafts.ts`): Die Seite legt den Text dort für den Friend-Chat ab und öffnet ihn, der Chat setzt ihn in ein leeres Eingabefeld. Einen angefangenen Text der Person überschreibt das nicht; sie bekommt dann einen Hinweis.

Beispiel: „Was steckt hinter den Meldungen zu Klima und Verkehr von heute?“ Der Entwurf nennt höchstens drei Begriffe oder Schlagzeilen der Karte.

## Figuren und Bewegung

- 15 WebP-Bilder, zusammen rund 0,65 MB, unter `apps/web/src/assets/friends/`; Vite gibt ihnen einen Hash im Namen, damit werden sie ohne eigene nginx-Regel dauerhaft gecacht. Die Ruhepose lädt sofort, die anderen nach dem ersten Rendern.
- Blinzeln alle 8–14 s, abwechselnd eine Geste alle 45–80 s, Hervorlugen hinter einer Karte etwa alle 4 Minuten, wenn die Kacheln aus dem Bild gescrollt sind.
- Keine Bewegung bei `prefers-reduced-motion`, im Hintergrund-Tab, beim Scrollen und Tippen, bei offenen Einstellungen und bei ausgeschalteten Friends.
- Ein Hook steuert die Zeiten, die Komponente zeigt nur eine Pose. Für Screenreader sind die Figuren Dekoration.
- Solis Flagge zum Europatag erscheint am 9. Mai in Europe/Berlin.

## Namen

„Briefing“ wird in Seitenleiste, Suche, Seitentitel und Slider zu „Friends“, der Link im Workplace zu „Zu den Friends“. „Tagesbriefing“ bleibt der Name von Groalas Nachricht. `briefing_lesen`, die Karten-Ids und `/api/friends` bleiben. `docs/CLAUDE-naming.md`, der Friends-Abschnitt in `CLAUDE.md` und die Nutzerdoku werden nachgezogen.

## Reihenfolge (ein PR, je Punkt ein Commit)

1. Server: Soli-Chat beim Einschalten anlegen, 14-Tage-Regel, Tests
2. Gemeinsames herauslösen: Chat öffnen, Bedienelemente der Einstellungen
3. Entwurf im Friend-Chat
4. Bilder, Figur, Bewegung
5. Kacheln
6. Seite, Pfad, Weiterleitungen, Namen
7. Messung, dann `FRIEND_ACCESS` auf `'alle'`, Datenschutztext, Doku

API und Web werden zusammen ausgeliefert.

## Abnahme

- Eine Person ohne Admin-Rechte sieht beide Kacheln, schaltet Soli ein und hat danach einen Chat; der nächste Takt nimmt sie auf.
- Groala einschalten schreibt das Briefing sofort, sofern es nach 5 Uhr ist und der Wochentag passt.
- Jede Einstellung der Kachel steht danach genauso im Dialog und umgekehrt.
- Alle alten Pfade landen auf der neuen Seite, mit der richtigen offenen Karte.
- Ein Entwurf landet im Chat des richtigen Friends, ohne gesendet zu werden.
- axe ohne Befund; Tastatur erreicht Schalter, „Mehr“ und Bereiche.
- Gesehen im Dev-Bypass: hell, dunkel, 390 px, 1100 px, Österreich, `prefers-reduced-motion`.

## Offen

Ungeprüft sind die Dauer eines Soli-Laufs, die Rechte an den 3D-Bildern (Quellen liegen in `scripts/friends-3d/`, also vermutlich eigene) und der Datenschutztext.
