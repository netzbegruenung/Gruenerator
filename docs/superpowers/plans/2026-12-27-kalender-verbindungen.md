# Kalender-Verbindungen: Umsetzungsplan

> **Für ausführende Agents:** Aufgabe für Aufgabe mit superpowers:subagent-driven-development oder superpowers:executing-plans. Je Schritt ein Haken.

Stand 27.12.2026, gelesen gegen `feat/kalender-feinheiten` (`e5a6629f3b`). Status: **freigegeben am 27.12.2026.**

**Ziel:** Grudels, Tagesbriefing und Benachrichtigungen kennen die Termine aus dem Grünerator-Kalender.

**Ansatz:** Kein neues System. Teil A zieht die Abgleichslogik aus dem Chat-Werkzeug in einen Dienst. Teil B gibt dem Briefing zwei weitere Quellen. Teil C ergänzt eine Tabelle für Erinnerungen, einen Minuten-Dienst und zwei Meldungen für Projekttermine.

**Grundlage:** `docs/superpowers/specs/2026-12-26-meetings-kalender-design.md`. Teil C hebt dort das Nicht-Ziel „Erinnerungen“ auf.

## Entschieden von Moritz

- Die Voreinstellung für Erinnerungen legt jede Person selbst fest.
- Alle Projektmitglieder erfahren, wenn ein Termin neu ist, verschoben wird oder ausfällt. An den Termin erinnert wird nur, wer das bei ihm einschaltet.

## Mit dem Plan freigegeben

1. Ohne eigene Wahl gilt **30 Minuten vorher**. Auswahl: keine, 10 Minuten, 30 Minuten, 1 Stunde, 1 Tag.
2. Ganztägige Termine erinnern **am Vortag um 18 Uhr** oder gar nicht.
3. Die Voreinstellung gilt nur für eigene Termine. Bei Projektterminen ist auch für die anlegende Person zuerst „keine“ gewählt.
4. Erinnerungen kommen über Glocke und Push, **nicht per Mail** (einschaltbar). Verschoben oder abgesagt kommt auch per Mail, „neuer Termin“ folgt der Projekteinstellung.
5. Der Grudel-Abgleich erscheint von selbst, füllt aber **nichts aus**.
6. Festgelegte Grudels zählen im Abgleich und im Briefing als Termine.

**Nicht dabei:** Erinnerungen an Google-, Outlook- und Abo-Termine (das tun deren Apps) und an Grudels, Einstellen der Erinnerung in der App, Zu- und Absagen, Serientermine.

## Regeln für alle Teile

- **Solange `MEETINGS_ADMIN_ONLY` gilt, bekommt nur etwas, wer den Kalender öffnen darf.** Immer `profileMayUseMeetings` fragen, nie `is_admin` selbst. Sonst bekämen Projektmitglieder Meldungen, deren Link sie nicht öffnen können.
- Was nicht lesbar war, heißt nie „frei“ oder „keine Termine“.
- Titel, Orte und Notizen stehen nie in einem Log.
- Zugriff auf Termine nur über `readableEventsSql` und `editRights`; jede Abfrage auf `calendar_events` trägt `deleted_at IS NULL`.
- Google- und Outlook-Termine werden nicht gespeichert und nicht über MCP ausgegeben.
- DB-Tests nie gegen die Dev-Datenbank. `services/` importiert nichts aus `routes/`.

## Worauf das Review achtet

1. Zwei API-Prozesse laufen gleichzeitig: Eine Erinnerung darf nur einmal kommen (C2).
2. Ein Termin wird verschoben, nachdem schon erinnert wurde: Es wird neu erinnert (C2).
3. Jemand verlässt das Projekt oder der Termin liegt im Papierkorb: keine Erinnerung mehr (C2).
4. Google fällt aus, eigene Termine sind lesbar: Das Briefing zeigt sie und nennt den Ausfall (B1).
5. Ein Termin wird beim Ziehen mehrmals verschoben: eine Meldung, nicht fünf (C4).

---

## Teil A: eigene Termine beim Antworten auf einen Grudel

### A1: Abgleich als Dienst

**Dateien:** neu `apps/api/services/schedulePolls/pollCalendar.ts` und `pollCalendar.vitest.ts`; ändern `routes/chat/agents/schedulePollTools.ts`

**Liefert:**

```ts
export interface PollCalendarMatch {
  options: { optionId: string; fit: SlotFit; events: string[] }[];
  read: string[];
  unreadable: string[];
  /** Google oder Outlook ist verbunden. */
  hasConnected: boolean;
}
export function matchPollCalendar(
  userId: string,
  options: readonly SchedulePollOption[],
  { withOwn }: { withOwn: boolean }
): Promise<PollCalendarMatch>;
```

- [ ] `readOwnCalendars` und das Zusammenführen der Anbieter aus `makePollCalendarTool` hierher verschieben. Das Werkzeug behält Rechte, Texte und Vorschlag.
- [ ] Festgelegte Grudels (`listDecidedPolls`) als weitere eigene Quelle aufnehmen.
- [ ] Tests: `an own appointment makes the slot busy`, `a decided poll makes the slot busy`, `an unreadable calendar is named and never counts as free`, `nothing readable gives no options`.
- [ ] `schedulePollTools.vitest.ts` bleibt inhaltlich unverändert grün.

### A2: Endpunkt

**Dateien:** `packages/contracts/src/{contracts/schedulePollsContract,schemas/schedulePolls}.ts`, `routes/schedulePolls/schedulePollsContractRouter.ts`, Tests in `schedulePollRouters.vitest.ts`

`GET /api/schedule-polls/match/:token` antwortet mit `options: { optionId, fit: 'free' | 'tight' | 'busy', events }[]`, `read`, `unreadable`. Er liegt hinter Anmeldung und Schalter. `Cache-Control: no-store`. `withOwn` kommt aus `profileMayUseMeetings`. Der Zugang zum Grudel läuft über `openPoll`.

- [ ] Tests: `refuses without a login`, `leaves own appointments out for who may not use the calendar`, `answers empty when no calendar exists`.

### A3: Hinweis je Termin

**Dateien:** `apps/web/src/features/meetings/termine/{AnswerView,PollPage,usePolls}`, `PollPages.vitest.tsx`

- [ ] Unter jeder Kachel steht „frei“, „knapp“ oder „belegt“ mit den Einträgen, zum Beispiel „17:00–18:00 Vorstand“. Der Hinweis gehört zum Namen des Buttons (`aria-describedby`) und steht nicht nur als Farbe da.
- [ ] Darüber ein Satz „Nur du siehst deine Termine.“ Unlesbare Kalender werden dort genannt.
- [ ] Geladen wird nur angemeldet, bei offenem Grudel und mit `useCanSeeAdminTools`. Antworten geht sofort, auch wenn der Abgleich lädt oder scheitert.
- [ ] Tests: `shows what is on at each date`, `answers while the calendar still loads`, `guests see no calendar hint`, `names a calendar that could not be read`, dazu axe.

---

## Teil B: Tagesbriefing (schließt Issue #7054)

### B1: Termine lesen

**Dateien:** `apps/api/services/friends/assistenz/inputs.ts`, `assistenz/inputs.db.vitest.ts`, `assistenzRun.db.vitest.ts`

- [ ] `loadEvents` liest für alle mit `profileMayUseMeetings` zusätzlich `loadCalendarView({ sources: ['event', 'poll'], external: false })` und `loadSubscriptions`, jede Quelle in einem eigenen `safe`.
- [ ] Schon beendete Termine von heute fallen weg. Derselbe Titel zur selben Zeit steht nur einmal da: Wer den Kalender in Google abonniert, hat jeden Termin doppelt.
- [ ] `events` ist nur `null`, wenn keine Quelle gelesen wurde. Jede ausgefallene Quelle setzt `unreadable`.
- [ ] Tests: `names own and project appointments`, `keeps own appointments when Google fails and says so`, `an appointment known twice is told once`, `reads nothing of the calendar without access to it`.

### B2: Schalter erreichbar machen

**Falle:** Groalas Schalter für den Kalender ist heute gesperrt, solange weder Google noch Outlook verbunden ist. Ohne diesen Schritt bliebe B1 für die meisten wirkungslos.

**Dateien:** die Stelle, die `calendarConnected` füllt, `routes/chat/agents/friendSettingsTool.ts`, `apps/web/src/features/settings/friends/friendControls.tsx`, `apps/mobile/components/settings/friendSettingsRows.tsx`

- [ ] Für Groala gilt der Kalender auch dann als vorhanden, wenn die Person den Grünerator-Kalender nutzen darf. Bei Soli ändert sich nichts. Das Feld `calendarConnected` bleibt, ausgelieferte Apps lesen es.
- [ ] Der Text am Schalter nennt Grünerator-, Google- und Outlook-Termine. Der Schalter bleibt für alle aus, bis die Person ihn einschaltet.
- [ ] Tests in den Einstellungen von Web, App und Chat-Werkzeug.

---

## Teil C: Erinnerungen und Meldungen

### C1: Tabelle und Einstellung

**Dateien:** Migration `zz_20270101_calendar_event_reminders.sql`, `schema.sql`, `database/schema/calendarEvents.ts`, `packages/contracts/src/schemas/calendar.ts`, neu `services/calendar/events/reminderRepository.ts` und `reminderRepository.db.vitest.ts`, `services/privacy/dataExport.ts`

```sql
CREATE TABLE IF NOT EXISTS calendar_event_reminders (
    event_id  UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    lead      TEXT NOT NULL CHECK (lead IN ('10m', '30m', '1h', '1d')),
    -- Der Beginn, an den schon erinnert wurde. Ein verschobener Termin hat einen anderen.
    sent_for  TIMESTAMPTZ,
    PRIMARY KEY (event_id, user_id)
);

-- Wartende Meldungen an ein Projekt (C4): je Termin und Projekt höchstens eine.
CREATE TABLE IF NOT EXISTS calendar_event_notices (
    event_id  UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
    group_id  UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    actor_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind      TEXT NOT NULL CHECK (kind IN ('created', 'changed', 'cancelled')),
    due_at    TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (event_id, group_id)
);
```

**Liefert:** `calendarReminderSchema = z.enum(['10m', '30m', '1h', '1d'])`, `setReminder(userId, eventId, lead | null)`, `getReminder`, `defaultReminder(userId)`, `setDefaultReminder(userId, lead | null)`.

- [ ] Die Voreinstellung liegt in `user_defaults.calendar`. Fehlt sie, gilt `30m`; `null` heißt keine.
- [ ] `createEvent` legt bei eigenen Terminen die Erinnerung an. Das optionale Feld `reminder` überschreibt die Voreinstellung. Der Weg über Chat und MCP geht durch dieselbe Funktion.
- [ ] Erinnern darf, wer den Termin lesen darf, nicht nur, wer ihn ändern darf.
- [ ] Tests: `a new own appointment takes the default`, `a project appointment reminds nobody by itself`, `a member may be reminded of what they cannot edit`, `who cannot read it gets 404`.

### C2: Dienst

**Dateien:** neu `services/calendar/events/reminderWorker.ts` und `reminderWorker.db.vitest.ts`, `server.ts`

- [ ] `createIntervalWorker`, jede Minute. **Ein** `UPDATE … RETURNING` setzt `sent_for` auf den Beginn und liefert, was fällig ist. So schickt auch bei mehreren Prozessen nur einer.
- [ ] Fällig heißt: Zeitpunkt erreicht, Beginn liegt noch vor uns, `sent_for` ungleich Beginn, Termin nicht im Papierkorb, für die Person noch lesbar. Ganztägig: Vortag 18 Uhr in Berlin, Beginn ist Mitternacht.
- [ ] Danach `profileMayUseMeetings`, dann `createNotification`. Im Log steht nur die Anzahl.
- [ ] Tests: `reminds once with two workers`, `reminds again after a move`, `skips what already began`, `skips trash and left projects`, `reminds of an all-day appointment the evening before`, `keeps the hour across the change of clocks`.

### C3: Meldungstypen

**Dateien:** `packages/contracts/src/schemas/notifications.ts`, `services/notifications/{notificationPreferences,NotificationService}.ts`, `apps/web/src/features/notifications/notificationPreferenceMeta.ts`

| Typ | Wichtigkeit | Push-Gruppe | Mail |
|---|---|---|---|
| `calendar_event_reminder` | 1 | `deadlines` | aus, einschaltbar |
| `calendar_event_changed` | 1 | `personal` | an, auch bei Projekteinstellung „nur Erwähnungen“ |
| `calendar_event_created` | 2 | `activity` | nach Projekteinstellung |

- [ ] Eine Erinnerung trägt kein `groupId` in `metadata`, sonst schaltet ein stumm gestelltes Projekt sie mit ab.
- [ ] Prüfen, dass ausgelieferte Apps unbekannte Typen in der Liste vertragen. Wenn nicht, für ältere Clients weglassen.

### C4: Meldungen im Projekt

**Dateien:** neu `services/calendar/events/eventNotices.ts` und `eventNotices.db.vitest.ts`, `eventRepository.ts`, `services/trash/trashRegistry.ts`

- [ ] Aufgerufen aus `createEvent`, `updateEvent`, `removeEvent` und beim Wiederherstellen, damit Web, Chat, MCP und Papierkorb gleich melden. Ein Fehler beim Melden lässt das Speichern nie scheitern.
- [ ] Gemeldet wird bei neu, neuer Zeit, neuem Ort, gelöscht, aus dem Projekt genommen und wiederhergestellt. Nicht bei Titel oder Notiz und nicht bei vergangenen Terminen.
- [ ] An alle aktiven Mitglieder mit Zugang zum Kalender, ohne die Person, die es geändert hat.
- [ ] Jede Änderung schreibt eine Zeile in `calendar_event_notices` oder verschiebt deren `due_at` auf in zwei Minuten. Der Dienst aus C2 holt fällige Zeilen mit `DELETE … RETURNING`, liest den aktuellen Stand des Termins und meldet einmal.
- [ ] Zusammenfassen: neu und dann verschoben bleibt „neu“; neu und gleich wieder gelöscht meldet nichts; gelöscht und wiederhergestellt innerhalb der zwei Minuten meldet nichts.
- [ ] Eine Absage nennt nur Titel und Zeit, die die Mitglieder vorher schon sehen konnten. Wird ein Termin aus dem Projekt genommen, wird deshalb nicht der neue Stand gelesen, sondern nur „entfällt im Projekt“ gemeldet.
- [ ] Tests: `tells the members but not the author`, `five moves give one notice with the last time`, `a new title tells nobody`, `a past appointment tells nobody`, `members without the calendar hear nothing`.

### C5: Oberfläche

**Dateien:** `calendarEventContract.ts`, `calendarEventHandlers.ts`, `apps/web/src/features/meetings/kalender/{EventDialog,CalendarPageDialogs,CalendarPage}.tsx`, `useAppointments.ts`, `events.vitest.tsx`, `apps/mobile/utils/actionUrl.ts`

- [ ] `PUT /api/calendar/events/:eventId/reminder` mit `{ reminder }`, `GET` und `PUT /api/calendar/settings` mit `{ defaultReminder }`. `calendarEventSchema` bekommt `reminder`.
- [ ] Auswahl „Erinnerung“ im Termin-Dialog, auch in der Leseansicht für Mitglieder ohne Schreibrecht. Bei ganztägigen Terminen nur „Am Vortag um 18 Uhr“ und „Keine“.
- [ ] Voreinstellung über „…“ → „Erinnerungen“ im Kalender.
- [ ] Ein Tipp auf die Meldung öffnet im Web den Termin, in der App die Kalenderliste.
- [ ] Tests: `starts with my default`, `a reader can set a reminder`, `offers the evening before for a whole day`, dazu axe.

---

## Ablauf und Aufteilung

Die drei Teile ändern keine gemeinsamen Dateien und laufen deshalb parallel.

| Wo | Teil |
|---|---|
| Nebenchat 1 | A |
| Nebenchat 2 | B |
| hier | C |

1. Neuer Branch `feat/kalender-verbindungen` von `feat/kalender-feinheiten` (PR #7060).
2. Jeder Nebenchat arbeitet in eigenem Worktree auf eigenem Branch und committet dort. Er pusht nicht, legt keinen PR an und startet nur die Tests, die er selbst schreibt oder ändert.
3. Ich prüfe jeden Diff und führe ihn lokal zusammen.
4. Danach gemeinsam: Wartbarkeit prüfen, Typprüfung, Lint und betroffene Tests nacheinander, Durchlauf im Dev-Bypass (Web 375, 820 und 1280 px, App im Simulator).
5. Datenschutztexte und Nutzerdoku um Erinnerungen, Briefing und Grudel-Abgleich ergänzen. Moritz liest sie vor dem Deploy.
6. Ein PR gegen `master`, sobald #7060 gemergt ist.
