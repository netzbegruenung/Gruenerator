# Terminumfragen: Plan fürs Redesign

Vorlage: Artefakt „Terminumfragen Redesign“. Bei Widerspruch gilt der Text der Übergabe.
Unverändert bleiben die Übersicht, der Teilen-Dialog und die Freigabe-Karte im Chat.

## Reihenfolge

Ein PR. Zuerst der fertige Stand in elf Commits, danach das Redesign:

1. **Regel „Passt am besten“**: `rankOptions` zieht nach `packages/shared/src/utils/schedulePolls.ts`. Server, Chat und Web nutzen dieselbe Funktion, weil die Summen im Web schon beim Klicken mitlaufen. `isBest` fällt aus dem Contract (noch nichts ausgeliefert).
   Neu: meiste Ja, dann meiste „Zur Not“; Gleichstand oder keine Zusage hebt nichts hervor. Prüfung: Unit-Tests.
2. **Erstellen und Bearbeiten**: `slots.ts` bekommt die reinen Funktionen (anlegen mit Dauer, Beginn verschieben, weitere Uhrzeit, übernehmen, Überlappung ersetzen). Darauf `MonthEditor.tsx` und `WeekEditor.tsx`, beide mit derselben Liste `SlotRow[]`. Prüfung: Unit-Tests je Regel, Umschalten verliert nichts.
3. **Abstimmen, Auswerten, Termin steht**: ersetzt am 26.12.2026, siehe „Abstimmseite neu“ unten. Aus dem ersten Stand bleibt `SaveBar.tsx` im Formular.
4. **Chat-Karte**: Kacheln in `SchedulePollToolUI.tsx`, kürzere Antwort über die Werkzeugbeschreibung.
5. **Prüfung im Browser**: 320, 390, 820, 1440 px, hell und dunkel, nur Tastatur, axe.

## Farben

- Buttons: `primaryButton` aus `features/meetings/components/buttons.ts` (`primary-600`), wie im Rest von Meetings.
- Einen passenden Gelb-Token gibt es nicht (`--color-status-yellow` ist dunkler und für Status gedacht). Neu: `--vote-maybe` (`#ffe14d`) und `--vote-maybe-soft` (`#ffe98f`), eigene Werte im Dunkelmodus.

## Die acht offenen Punkte

1. **Ende vor Beginn, nach Mitternacht**: Hinweis direkt an der Zeile, Speichern bleibt aus. Termine enden spätestens 23:59; wandert das Ende beim Verschieben darüber, wird es dort gekappt. Über Mitternacht geht nicht.
2. **Zwei gleiche Termine**: Hinweis „Doppelt, zählt nur einmal“. Speichern geht, die Terminzahl zählt ihn einmal.
3. **Vor 8 oder nach 22 Uhr**: Das Wochenraster wächst auf volle Stunden, sobald in der Woche ein solcher Termin liegt.
4. **Gast ohne Namen**: Pflichtfeld. „Antwort speichern“ springt ins Namensfeld und zeigt dort den Fehler.
5. **Bearbeiten mit Antworten**: Unveränderte Termine behalten ihre Antworten. Geänderte oder entfernte verlieren sie, nach einer Rückfrage. Neu: Die Zeile zeigt vorher, wie viele Antworten daran hängen.
6. **Frist vorbei, nichts festgelegt**: Hinweis oben, Antworten sichtbar, aber gesperrt. Wer angelegt hat, kann festlegen oder die Frist verlängern.
7. **Gast, wenn der Termin steht**: Karte mit Zahlen und Kalender-Knopf. Keine Namen, kein „Wieder öffnen“.
8. **Fehler und Laden**: Platzhalter beim Laden. Beim Speichern „Wird gespeichert …“. Bei einem Fehler bleibt die Eingabe stehen, die Meldung steht über der Leiste. Wurde inzwischen geschlossen, lädt die Umfrage neu.

## Was im Entwurf fehlt

- **Ort**: „+ Ort“ neben „+ Beschreibung“, offen, sobald etwas drinsteht. „Notiz“ heißt dann überall „Beschreibung“.
- **Termine ohne Ende** („ab 19 Uhr“, entstehen im Chat): bleiben so; in der Woche ein Block von 30 Minuten mit „ab 19:00“.
- **Antwort zurückziehen**: bleibt als Textknopf unter den Antworten.
- **Antworten verwalten**: Dialog im Menü am Titel.
- **Festlegen**: Die Rückfrage klappt in der Karte auf, weil die Nachricht nicht zurückholbar ist.
- **Viele Termine im Chat**: Die Karte zeigt eine Kachel pro Tag mit allen Uhrzeiten, darüber „28 Termine, 11.–24. Januar 2027“. Nach 14 Tagen steht „und 3 weitere Tage“.
- **MCP**: Dort gibt es keine Karte, also gilt „Termine nicht noch einmal aufzählen“ nur im Chat.

## Abstimmseite neu (26.12.2026)

`/termine/:token` hat zwei Ansichten, überall ohne Tabelle: `AnswerView.tsx` (ein Tipp je Termin) und `ResultView.tsx` mit `ResultCard.tsx` (zuerst der beste Termin). Kopf wie in den Docs: `PollHeader.tsx`.

- **Weiß heißt Nein.** Beim Speichern bekommt jeder nicht gewählte Termin `no`, auch eine Antwort ganz ohne Ja lässt sich speichern.
- **Später hinzugefügter Termin**: fehlt in alten Antworten, erscheint weiß und zählt erst nach dem nächsten Speichern als Nein.
- **Gleichstand**: Die Seite nennt ihn („Einer von 3 gleich guten Terminen“, `bestPollOptions`). Die Chat-Karte hebt bei Gleichstand weiter nichts hervor (`bestPollOption`).
- **Gäste** sehen nur Zahlen und keine Karte „Passt am besten“. Festlegen und wieder öffnen kann nur, wer die Umfrage angelegt hat.
- **Abbrechen** neben „Antwort speichern“ führt ohne Speichern zurück zur Auswertung.
