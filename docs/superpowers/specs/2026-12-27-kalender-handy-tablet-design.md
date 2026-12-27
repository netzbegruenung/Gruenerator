# Kalender auf Handy und Tablet (Variante A): Web

Übergabe von Moritz vom 27.12.2026, Web-Teil. Den App-Teil (Monatsraster über der Liste) baut ein eigener PR.
Design: https://claude.ai/artifact/XnzbTBFMUKt3G6KtKGJ3Yk, Seite „Variante A (gewählt)“. Variante B wird nicht gebaut. Die Zeichnung ist ein Klick-Prototyp mit Testdaten: Aufbau, Maße und Verhalten übernehmen, nicht den Code.

`/meetings/kalender/mein` und `/meetings/kalender/:projekt` bekommen unter 1280 px eine neue Oberfläche. **Der Desktop ab 1280 px bleibt, wie er ist.** API, Contracts und Datenabruf ändern sich nicht.

## Seit der Übergabe geändert

- Der Stand ist nicht mehr `master` (`ce0ae502`), sondern `feat/kalender-verbindungen`. PR #7060 hat die Grenze der Seitenleiste auf 1024 px gelegt (`hasSidebar` in `CalendarPage.tsx`). Diese Zwischenlösung geht in der Dreiteilung auf.
- Das Drei-Punkte-Menü heißt im Code `moreActions` und hat zusätzlich „Erinnerungen“. Es wird unverändert übernommen.
- Der Termindialog hat eine Auswahl „Erinnerung“ (`Reminders.tsx`). Daran ändert sich nichts.

## 1. Drei Bereiche

| Breite | Aufbau | Ansichten | Neu |
|---|---|---|---|
| unter 768 | Handy | Monat, 3 Tage, Liste (unten) | runder Knopf unten rechts |
| 768 bis 1279, hochkant | Tablet | Tag, Woche, Monat, Liste (oben) | runder Knopf unten rechts |
| 768 bis 1279, quer | Tablet | Tag, Woche, Monat, Liste (oben) | Knopf „Neu“ oben rechts |
| ab 1280 | heutiger Desktop | wie heute, mit Jahr | wie heute |

- Die Dreiteilung wird einmal bestimmt und nach unten gereicht.
- **Beim Drehen oder Ändern der Fensterbreite bleiben Datum, geöffneter Termin und Dialog erhalten.** `CalendarSurface` darf dabei nicht neu montiert werden.
- Ein kleines Laptopfenster unter 1280 px bekommt die Tablet-Fassung. Das ist gewollt.

## 2. Kopfzeile (Handy und Tablet)

Eine Zeile statt Kopf, Chips und Werkzeugleiste. Grundlage bleibt `FloatingEditorHeader inline`. `EventCalendarToolbar` und der äußere Rahmen von `EventCalendar` entfallen unter 1280 px (Schalter am Bauteil, keine Kopie). Von links:

1. **Pille**, 48 hoch: Zurück (wie heute zu `CALENDAR_PATH`), dann ein Knopf „Dezember 2026“ mit Pfeil. Er öffnet die Monatswahl.
2. Nur Tablet: zurück- und vorblättern, je 44 × 44.
3. **Heute**: Kalenderblatt-Symbol mit der heutigen Tageszahl, 44 × 44.
4. Nur Tablet: Ansichten als Segment.
5. **Kalender auswählen**, 44 × 44.
6. **Drei Punkte**: das vorhandene Menü, unverändert.
7. Nur Tablet quer: `NewButton`.

**Der Name darf nicht verloren gehen.**

- Projektkalender: Projektname als zweite Zeile unter dem Monat, 13 px, `text-muted-foreground`, einzeilig gekürzt, voller Name in `title`.
- Mein Kalender: keine zweite Zeile. Die `h1` heißt für Screenreader „Mein Kalender, Dezember 2026“, im Projekt entsprechend mit Projektname.
- `PillTitle` ist für Umbenennen gebaut und passt hier nicht. Nimm `PillButton`.

**Monatswahl:** `Popover` aus `@gruenerator/ui`. Oben Jahr mit Pfeilen, darunter 3 × 4 Monate, je 48 hoch, der gezeigte Monat gefüllt. Auswahl ruft `controller.gotoDate` auf den Ersten und schließt. Sie ersetzt unter 1280 px die Jahresansicht.

## 3. Ansichten und Adresse

`useCalendarAddress.ts` ist die einzige Stelle für Namen. Vorhandene Namen bleiben gültig.

- Neu: `dreitage` für eine eigene FullCalendar-Ansicht `{ type: 'timeGrid', duration: { days: 3 } }`. Sie beginnt beim gewählten Tag, blättern geht drei Tage weiter.
- Hat ein Bereich die Ansicht der Adresse nicht, öffnet die nächstliegende mit demselben Datum. Handy: `woche` und `tag` werden `dreitage`, `jahr` wird `monat`. Tablet: `dreitage` wird `woche`, `jahr` wird `monat`. Desktop: `dreitage` wird `woche`. Dieselbe Regel gilt beim Drehen des Geräts.
- Start ohne Adresse: **Handy `monat`** (heute `liste`), Tablet und Desktop `woche`.
- `navLinkDayClick` öffnet heute `timeGridDay`. Am Handy öffnet ein Tageskopf stattdessen `dreitage` ab diesem Tag.
- Liste unter 1280 px: `{ type: 'list', duration: { weeks: 6 } }` ab Montag der Woche statt einer einzelnen Woche. Die Schnittstelle erlaubt der Seite 378 Tage je Anfrage.

## 4. Handy

**Leiste unten**

- Segment „Monat · 3 Tage · Liste“, 56 hoch, daneben der runde Neu-Knopf, 56 × 56. Abstand 12, Rand 16.
- `bottom: calc(1.25rem + env(safe-area-inset-bottom))`. Dahinter läuft der Inhalt in die Seitenfarbe aus, damit nichts zwischen Segment und Knopf durchscheint.
- Der Inhalt bekommt unten so viel Abstand, dass der letzte Eintrag frei steht.
- `Tabs`/`TabsTrigger` wie heute in der Werkzeugleiste, auch ohne `aria-controls`.

**Neu:** öffnet das vorhandene `newActions`-Menü nach oben. Im Projektkalender öffnet der Knopf direkt den Termindialog, wie heute. Zugänglicher Name „Neu“. `focusAfterWrite` zeigt weiter auf diesen Knopf.

**Monat**

- Raster ohne Linien, Zeile 50 hoch, Tageszahl im Kreis 34.
- Heute: `bg-chart-1/50` wie bisher. Gewählter Tag: `primary-600` mit weißer Zahl. Ist heute gewählt, gewinnt „gewählt“.
- Unter der Zahl höchstens drei Punkte, 6 px, in der Farbe des Kalenders. `aria-label` des Tages nennt Datum und Anzahl der Einträge.
- Nur so viele Wochen, wie der Monat braucht: `fixedWeekCount: false`.
- Darunter die Liste **ab dem gewählten Tag bis zum Ende des Rasters**. Hat der gewählte Tag nichts, steht dort „Nichts geplant“.
- Tippen auf einen Tag wählt ihn und legt **keinen** Termin an. Der Termindialog schlägt danach den gewählten Tag vor (`shownDay()`).

**3 Tage**

- Drei Spalten, Stunde 66 hoch, Zeitspalte 48. Beim Öffnen steht 08:30 oben.
- Titel zweizeilig. Unter einer Stunde nur der Titel, ab einer Stunde auch die Uhrzeit.
- Ganztägige Einträge zweizeilig über dem Raster, höchstens drei, dann „+n“.
- Tippen in eine freie Stelle legt wie heute einen Termin an.

**Liste**

- Links 40 breit: Wochentag und Tageszahl. Rechts Symbolkachel 36, Titel 16/22 ohne Kürzung, darunter 14/19 „10:30–12:00 · Termin“. Steht ein Projekt oder Kalendername am Eintrag, ersetzt er die Art.
- Trennlinie zwischen Tagen, Monatsname als Überschrift beim Monatswechsel.

**Wischen** nach links und rechts blättert in Monat und 3 Tage. Es darf weder das senkrechte Scrollen noch das Verschieben eines Termins (langes Drücken) stören. Tastatur und Screenreader: Monatswahl und Heute reichen für Monate, für 3 Tage zusätzlich zwei nur bei Fokus sichtbare Knöpfe „Vorherige 3 Tage“ und „Nächste 3 Tage“.

## 5. Tablet

- Die Seitenleiste entfällt, das Raster nutzt die volle Breite.
- **Monat:** Kalenderwoche als schmale Spalte links (32), nur waagerechte Linien. Jeder Eintrag ist eine Fläche, auch mit Uhrzeit (`eventDisplay: 'block'`): Uhrzeit fett in eigener Zeile, darunter der Titel, hochkant bis drei Zeilen, quer bis zwei. `dayMaxEvents: 3` bleibt. **Zeilen wachsen mit dem Inhalt**, nichts wird unten abgeschnitten.
- **Woche:** Stunde hochkant 90, quer 66. Titel hochkant bis drei Zeilen, quer bis zwei.
- **Liste:** Datum, Kachel, Uhrzeit (100 breit), Titel mit Art darunter.
- Silbentrennung an (`hyphens: auto`, `lang="de"` ist gesetzt).

## 6. Kalender auswählen

- Handy: `Sheet side="bottom"`, oben rund 24, höchstens 85 % der Höhe, scrollt. Tablet: `Popover`, 320 breit, scrollt.
- Inhalt ist in beiden Fällen `CalendarGroups` mit allen Gruppen aus `calendarGroups.tsx`, also auch „Abonnierte“ und „Verbundene Kalender“. `isCompact` fällt danach weg.
- Häkchen wirken sofort, die Auswahl bleibt offen.
- **Fokus:** `createButton` und `addButton` liegen in der Auswahl und sind Rücksprungziele nach dem Löschen. Ist die Auswahl zu, geht der Fokus auf den Knopf „Kalender auswählen“. Auch Dialoge prüfen, die aus der offenen Auswahl starten (Umbenennen, Farbe, Löschen).
- Hinweise zu nicht lesbaren Kalendern (`problems`) bleiben über dem Kalender und wandern nicht in die Auswahl.

## 7. Technik

**FullCalendar bleibt die einzige Datenquelle.** Sources, Entdoppeln, Farben und Nachladen in `feedSources.ts` bleiben unangetastet. Die Liste unter dem Monat liest die Einträge des sichtbaren Zeitraums aus dem Kalender (`eventsSet` bzw. `api.getEvents()`) und ruft nichts selbst ab.

**Eine Zeile, zwei Orte:** Ein Bauteil (Kachel, Titel, Unterzeile) für `eventContent` der Listenansicht und für die Liste unter dem Monat. Klick und Dialog laufen über das vorhandene `eventClick`.

**Gestaltet wird über FullCalendar-Optionen**, nicht über Selektoren auf sein DOM (`docs/CLAUDE-monorepo.md`).

**Farben.** Unter 1280 px sind Flächen hell statt voll, gerechnet aus der Kalenderfarbe:

| | Fläche | Schrift |
|---|---|---|
| hell | `color-mix(in oklab, var(--fc-event-color) 14%, var(--background))` | `color-mix(in oklab, var(--fc-event-color) 75%, black)` |
| dunkel | `color-mix(in oklab, var(--fc-event-color) 35%, var(--background))` | `color-mix(in oklab, var(--fc-event-color) 35%, white)` |

Laut Übergabe für alle 13 Farben gerechnet: mindestens 7,0:1 hell und 6,5:1 dunkel. Punkte und Symbole nehmen die volle Farbe. Die gesprochene Art (`sr-only`) in `eventContent` bleibt Pflicht, ebenso Projekt und Kalendername im `title`. Der dunkle Modus ist nicht gezeichnet: Tabelle und vorhandene Tokens nehmen.

**Zuerst ausprobieren:**

1. Zweizeilige Einträge in Monat und 3 Tage: FullCalendar misst die Höhe selbst. `eventShortHeight` steht auf 50, ein 40-Minuten-Termin am Handy ist 44 hoch und fällt damit in die einzeilige Kurzform.
2. Ansichtswechsel beim Drehen ohne Neumontage.
3. Punkte über `eventContent` im Monat, ohne dass FullCalendar „+n“ dazusetzt.

## 8. Nicht bauen

- keine Jahresansicht unter 1280 px
- keine neuen Einträge in Menüs
- kein Aufziehen vom Wochenstreifen zum Monat (Variante B)

## 9. Tests

Absichtlich geändert, alle anderen bleiben grün:

- `CalendarPage.vitest.tsx`: „starts at %i px“ (1024 bleibt `woche`, 375 wird `monat`), „puts the selection above the calendar on a phone“ und die Tests aus #7060 für 375 und 820 px. `subscriptions.vitest.tsx`: „are listed above the calendar on a phone“.
- Tests, die Seitenleiste oder Jahr erwarten, laufen in jsdom bei 1024 px und landen jetzt im Tablet: ihre Breite auf 1280 setzen, nicht die Erwartung ändern.

Neu: Zuordnung der Ansichten je Bereich inklusive `jahr` und `dreitage`; Datum und offener Dialog überleben den Wechsel der Breite; Tippen auf einen Tag im Handy-Monat wählt und öffnet keinen Dialog; Liste unter dem Monat mit Einträgen des gewählten Tages, „Nichts geplant“, aber nicht bei unlesbarer Quelle oder während des Ladens; Projektname im Kopf; Fokus nach Löschen bei geschlossener Auswahl; `axe` für Handy-Monat und offene Auswahl.

## 10. Abnahme

- [ ] 375, 390, 768, 820, 1180 und 1279 px: nichts läuft seitlich über, kein Titel endet nach drei Buchstaben
- [ ] 1280 px und breiter: kein Unterschied zum Stand davor
- [ ] Auf 390 × 844 beginnt der Monat direkt unter der einen Kopfzeile
- [ ] Tablet quer, Tag mit drei Einträgen: alle drei ganz lesbar
- [ ] Alle Knöpfe mindestens 44 × 44
- [ ] Hell und dunkel, bei 200 % Schriftgröße
- [ ] iPhone mit Home-Balken: die Leiste unten sitzt darüber
- [ ] Projektkalender zeigt den Projektnamen
- [ ] CI ist grün
