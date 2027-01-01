# Terminumfragen: Design und Umsetzungsplan

Stand 25.12.2026, gelesen gegen `origin/master` `e4af4ebb52` (mit #6971). Status: **freigegeben am 25.12.2026.**

## 1. Worum es geht

Im Bereich „Meetings“ kann eine Person eine Terminumfrage anlegen („Wann können alle?“), den Link verschicken oder sie in ein Projekt teilen, Antworten sammeln und am Ende einen Termin festlegen. Das geht von Hand, im Chat und über MCP. Vorbild für den Ablauf ist [Rallly](https://github.com/lukevella/rallly).

**Von dir entschieden**

1. **Eigene zuerst:** „Terminumfrage“ legt immer eine eigene an. nuudel läuft nur, wenn nuudel genannt wird, und für Abstimmungen ohne Termine.
2. **Teilnahme pro Umfrage wählbar:** Standard ist nur mit Konto (Link oder Projekt). Der öffentliche Link für Gäste ohne Konto lässt sich je Umfrage einschalten.
3. **Erst nur Admins:** eigener Schalter für Web, Chat und MCP. Antworten können alle Eingeladenen.

**Vorgabe:** simpel, vorhandene UI wiederverwenden, klare Architektur.

**Nicht-Ziele:** Zeitzonen, Einladungs- und Erinnerungsmails, Kommentare in der Umfrage, Eintrag in fremde Kalender, Abstimmungen ohne Termine (bleibt nuudel), eigene App-Seite (die App öffnet die Webseite), Abstimmen direkt in der Chat-Karte.

## 2. Was Rallly macht und was wir übernehmen

Rallly steht unter AGPL-3.0 und baut auf Next.js und Prisma. Wir übernehmen den Ablauf, keinen Code.

| Rallly | Bei uns |
|---|---|
| Ja / Zur Not / Nein je Termin | übernommen |
| Rangfolge: erst wer kann (Ja + Zur Not), dann reine Ja; Gleichstand zeigt mehrere | übernommen, nur auf dem Server gerechnet |
| Umfrage-Zeile sperren (`FOR UPDATE`), Status in derselben Transaktion prüfen | übernommen |
| Antwort ohne Konto, später änderbar über Geheimnis je Antwort | übernommen, als Cookie statt Mail-Link |
| Kalenderdatei nach dem Festlegen | übernommen |
| Zeitzonen, Videokonferenz, Einladungsmails, Kommentare, Sichtbarkeitsstufen, Aktivitätslog | weggelassen |

## 3. Ansätze

### 3a. Wie eine Umfrage ins Projekt kommt

- **A: über `group_content_shares` (empfohlen).** Die Umfrage wird ein weiterer Inhaltstyp neben Docs und Notebooks. Feed, „Alle“, Kommentare, Anheften und die Benachrichtigung an die Mitglieder kommen damit ohne eigenen Code. Preis: eine Handvoll Register (Feed-Art, Symbol, Ziel in Web und App) muss den neuen Typ kennen.
- **B: eigene Tabelle wie `meeting_shares`.** Weniger Register, aber die Umfrage wäre im Projekt nicht zu sehen. Genau das soll sie sein.

### 3b. Seiten

- **A: eine Adresse je Umfrage, `/termine/<token>` (empfohlen).** Alle öffnen dieselbe Seite; wem die Umfrage gehört, sieht dort zusätzlich Teilen, Bearbeiten, Festlegen, Löschen. Der Link aus der Adresszeile ist immer der richtige zum Verschicken.
- **B: getrennte Verwaltungs- und Abstimmseite wie bei Rallly.** Zwei Seiten mit fast gleichem Inhalt, und man verschickt leicht den falschen Link.

### 3c. Wie Gäste ihre Antwort später ändern

- **A: Cookie im selben Browser (empfohlen).** Kein zweiter Link, keine E-Mail-Adresse. Auf einem anderen Gerät geht es nicht; dann löscht die Person, der die Umfrage gehört, die alte Antwort, und der Gast antwortet neu.
- **B: persönlicher Änderungslink.** Geht auf jedem Gerät, muss aber aufgehoben oder gemailt werden, und dafür bräuchten wir die Adresse.

## 4. Datenmodell

Migration `zz_20261228_schedule_polls.sql` (sortiert nach `zz_20261227a_friend_frame.sql`), dazu `database/schema/schedulePolls.ts`. Kein Eintrag in `schema.sql`, wie bei `meetings`.

```sql
CREATE TABLE schedule_polls (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  share_token  TEXT NOT NULL UNIQUE,                -- 32 Hex, wie Explainables
  title        TEXT NOT NULL,
  description  TEXT,
  location     TEXT,
  link_access  TEXT NOT NULL DEFAULT 'account' CHECK (link_access IN ('account','public')),
  closes_on    DATE,                                -- letzter Tag zum Antworten
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at   TIMESTAMPTZ
);

CREATE INDEX idx_schedule_polls_trashed ON schedule_polls (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE schedule_poll_options (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id     UUID NOT NULL REFERENCES schedule_polls(id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  start_time  TIME,                                 -- NULL = ganztägig
  end_time    TIME,
  chosen_at   TIMESTAMPTZ,
  CHECK (end_time IS NULL OR (start_time IS NOT NULL AND end_time > start_time)),
  UNIQUE NULLS NOT DISTINCT (poll_id, day, start_time, end_time)
);
CREATE UNIQUE INDEX schedule_poll_one_chosen ON schedule_poll_options (poll_id) WHERE chosen_at IS NOT NULL;

CREATE TABLE schedule_poll_answers (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id            UUID NOT NULL REFERENCES schedule_polls(id) ON DELETE CASCADE,
  user_id            UUID REFERENCES profiles(id) ON DELETE CASCADE,
  guest_name         TEXT,
  guest_secret_hash  TEXT,                          -- sha256, nie das Geheimnis selbst
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((user_id IS NULL) = (guest_secret_hash IS NOT NULL)),
  CHECK ((user_id IS NULL) = (guest_name IS NOT NULL)),
  UNIQUE (poll_id, user_id)
);

CREATE TABLE schedule_poll_votes (
  answer_id  UUID NOT NULL REFERENCES schedule_poll_answers(id) ON DELETE CASCADE,
  option_id  UUID NOT NULL REFERENCES schedule_poll_options(id) ON DELETE CASCADE,
  vote       TEXT NOT NULL CHECK (vote IN ('yes','maybe','no')),
  PRIMARY KEY (answer_id, option_id)
);
```

- **Status wird abgeleitet**, nie gespeichert: `decided` (ein Termin gewählt) → `closed` (`closes_on` vorbei) → `open`. Kein Job, kein Widerspruch zwischen Spalten.
- **Fehlende Stimme = „noch offen“.** Kommt nachträglich ein Termin dazu, sieht man, wer ihn noch nicht beantwortet hat.
- **Zeiten sind Ortszeit** (Berlin und Wien laufen gleich). „Heute“ kommt aus `berlinDay` (`services/briefing/time.ts`).
- **Grenzen:** 50 Termine, 200 Antworten, Titel 200, Name 80 Zeichen.
- `NULLS NOT DISTINCT` braucht Postgres 15; Prod läuft auf 17. Vor dem Merge für bgst prüfen.

## 5. Zugriff

Eine Funktion, `services/schedulePolls/pollAccess.ts`, für alle Türen:

| Wer | `account` | `public` |
|---|---|---|
| Eigentümer*in | verwalten + antworten | verwalten + antworten |
| Mit Konto und Link (auch aus dem Projekt-Feed) | antworten | antworten |
| Ohne Konto, mit Link | 401, Seite bietet Login an | antworten |
| Unbekannt, im Papierkorb | 404 | 404 |

Das Teilen ins Projekt gibt keine eigenen Rechte, es zeigt den Link. Mitglieder haben immer ein Konto. Deshalb braucht die Seite keine Mitgliedschaftsprüfung.

**Gäste sehen Zahlen, keine Namen** (mein Vorschlag). Wer mit wem an einem Grünen-Treffen teilnimmt, lässt auf politische Haltung schließen (Art. 9 DSGVO), und ein öffentlicher Link wandert weiter. Namen sehen Eingeloggte. Der Server lässt die Namen für Gäste weg, nicht das Frontend. Ausnahme: Wer eingeladen hat, steht über der Umfrage; Formular und Teilen-Dialog sagen das.

## 6. API

Neues Präfix, weil `/api/meetings` komplett hinter dem Admin-Gate liegt (`routes.ts:693`).

**`schedulePollsContract`**: `/api/schedule-polls`, `requireAuth`, Gate `requireSchedulePolls`

| Route | Zweck |
|---|---|
| `GET /` | eigene und in meinen Projekten geteilte |
| `POST /` | anlegen |
| `PATCH /:id` | Titel, Beschreibung, Ort, Frist, Link, `addOptions`, `removeOptionIds`, `discardVotes` |
| `PUT /:id/decision` | `{ optionId }`, `null` öffnet wieder |
| `DELETE /:id` | in den Papierkorb |
| `DELETE /:id/answers/:answerId` | eine Antwort entfernen |

**`publicSchedulePollsContract`**: `/api/schedule-polls/shared/:token`, `optionalAuth`, in `routes.ts` **vor** dem `requireAuth`-Präfix (Vorbild Explainables, `routes.ts:663-670`)

| Route | Zweck |
|---|---|
| `GET /` | Umfrage samt Ergebnis, Sicht je nach Person |
| `PUT /answer` | eigene Antwort setzen (legt an oder ersetzt) |
| `DELETE /answer` | eigene Antwort zurückziehen |

- **Entfernen mit Stimmen:** Hat ein Termin Stimmen, antwortet `PATCH` mit 409 `OPTION_HAS_VOTES`, außer `discardVotes: true` ist gesetzt. So verschwindet nichts still.
- **Festgelegter Termin:** lässt sich nicht entfernen (409 `OPTION_IS_CHOSEN`), erst wieder öffnen.
- **Geschlossen oder festgelegt:** Schreiben an `/answer` gibt 409 `POLL_CLOSED`.
- **Sperre:** Jeder Schreibweg sperrt zuerst die Umfrage-Zeile. Damit sind Grenze, Status und das Entfernen von Terminen gegen gleichzeitige Antworten dicht.
- **Gast-Cookie:** `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/schedule-polls/shared/<token>`, gültig bis zum Löschtag. 32 Zufallsbytes, gespeichert nur als Hash. `apps/api` hat keinen `cookie-parser`; Setzen geht über `res.cookie` von Express, Lesen über einen kleinen Helfer.
- **Limiter für Gäste:** 20 Schreibversuche je 15 Minuten und IP (Vorbild `routes/parteitage/unlockLimiter.ts`). Die vorhandenen allgemeinen Limits sind dafür zu locker.

### Schichten

```
packages/contracts   schemas/schedulePolls.ts, contracts/{schedulePolls,publicSchedulePolls}Contract.ts
apps/api
  services/schedulePolls/
    adminOnlyGate.ts         SCHEDULE_POLLS_ADMIN_ONLY, profileMayUseSchedulePolls()
    pollAccess.ts            die eine Zugriffsentscheidung
    pollRepository.ts        SQL, Sperre, Papierkorb, Purge
    pollService.ts           anlegen, ändern, festlegen, antworten; Regeln und Benachrichtigungen
    pollResults.ts           Rangfolge und Sicht je Person (rein, ohne DB)
  routes/schedulePolls/      Contract-Router, Limiter, Gast-Cookie: nur HTTP
  routes/chat/agents/schedulePollTools.ts     ruft pollService
  routes/mcp-server/schedulePollTools.ts      wickelt die Chat-Werkzeuge ein
  services/cleanup/schedulePollSweeper.ts
apps/web/src/features/meetings/termine/
```

Regel: **Router, Chat und MCP enthalten keine Fachregeln.** Was erlaubt ist, steht in `pollService` und `pollAccess`.

## 7. Web

| Adresse | Seite | Wer |
|---|---|---|
| `/meetings/termine` | Liste, als Tab neben „Aufnahmen“ (`UnderlineTabs`) | Schalter |
| `/meetings/termine/neu` | Formular | Schalter |
| `/termine/:token` | Umfrage: antworten, Ergebnis, verwalten | alle mit Link (`public: true`, `noChrome` wie `/e/:token`) |
| `/termine/:token/bearbeiten` | dasselbe Formular, gefüllt | Eigentümer*in |

`/meetings/termine…` steht in `routes.ts` vor `/meetings/:slug`.

**Formular**

```
Neue Terminumfrage
Titel            [ Vorstandssitzung Januar            ]
Ort (optional)   [ Geschäftsstelle oder Link          ]
Notiz (optional) [                                    ]

Termine          ‹ Januar 2027 ›     Di 12.01.  [18:00]–[20:00]  ✕
                 Kalender, mehrere   Do 14.01.  [18:00]–[20:00]  ✕
                 Tage anklickbar     ☐ Ganztägig   Zeiten für alle übernehmen

Antworten bis (optional)  [ 08.01.2027 ]
Auch ohne Konto           [ ○ ]  Wer den Link hat, kann mit Namen antworten.
                                             [ Umfrage erstellen ]
```

**Umfrage** (untereinander statt Tabelle: passt auf 375 px und liest sich mit Screenreader)

```
Vorstandssitzung Januar                      [Teilen] [⋯]
Geschäftsstelle · Antworten bis 8. Januar

Di 12. Januar, 18–20 Uhr     ★ Passt am besten · 5 können, 1 zur Not
  ( Ja ) ( Zur Not ) ( Nein )             Anna, Bernd, … ▾   [Festlegen]
Do 14. Januar, 18–20 Uhr     3 können
  ( Ja ) ( Zur Not ) ( Nein )             …
                                             [ Antwort speichern ]
Diese Umfrage wird am 14. April 2027 gelöscht.
```

Nach dem Festlegen steht oben „Termin steht: Di 12. Januar, 18–20 Uhr“ mit „In Kalender speichern“ (.ics).

- **Vorhandene Bausteine:** `Calendar` (`mode="multiple"`), `ToggleGroup`, `Dialog`/`DialogFrame`, `Switch`, `SettingRow`, `CopyLinkRow`, `StatusBanner`, `AvatarGroup`, `WidgetNote`, `useConfirm`, `UnderlineTabs`; Uhrzeit über `<input type="time">`. Neu sind nur Terminzeile und Formular.
- **Teilen-Dialog:** Link kopieren, Schalter „Auch ohne Konto“, Projekt wählen. Das Projekt läuft über `addItemsToGroup` (`@gruenerator/shared/groups`).
- **.ics:** reine Funktion in `packages/shared`, Download über das vorhandene `downloadBlob`. Kein Endpunkt nötig.
- **Login:** Die 401-Ansicht folgt `PublicExplainablePage` (`buildLoginUrl`).
- **Öffentlich an zwei Stellen eintragen:** `public: true` reicht nicht. `/termine/` muss auch in `PUBLIC_PREFIXES` (`utils/authRedirect.ts`), sonst leitet jeder 401 Gäste zum Login um; dazu `EXPECTED_PUBLIC_PATHS` in `routes.vitest.ts`.

## 8. Projekte

Neuer Inhaltstyp `schedule_polls`, Feed-Art `terminumfrage`. Zu ergänzen:

- `packages/contracts/src/schemas/groups.ts` (`groupContentTypeSchema`, Antwort-Schema mit neuem Bucket)
- `services/groups/groupContent.ts` (`CONTENT_LABELS`: „eine Terminumfrage“; Bucket-Interface, `contentByType`, `keyMap`, Abfrage mit `share_token` und `deleted_at IS NULL`)
- `packages/shared/src/groups/feed.ts` (`GROUP_FEED_KINDS`, angehängt; Schleife in `toGroupFeedItems`, `slug` trägt den Token; `projectAreaOf` → `office` neben den Boards, sonst landet sie unter dem Wissen für Chats)
- `routes/chat/agents/groupTools.ts` (`groupContentRows`), sonst zeigt das Werkzeug `groups` sie nie
- Web `groupFeedPresentation.ts` (Symbol, Ziel) und `AddExistingPicker.tsx`
- App `components/projekte/feedIcons.ts`, `hooks/useGroupContent.ts` (öffnet `/termine/<token>` im Web-Viewer), API-Liste `EMBEDDABLE_PATH_PREFIXES` um `/termine/`

Projektmitglieder antworten, sie verwalten nicht. Die Freigabe ist immer nur lesend.

## 9. Chat

| Werkzeug | Tut | Rückfrage |
|---|---|---|
| `terminumfragen_lesen` | Liste, oder eine Umfrage mit Ergebnis (Id oder Link) | nein |
| `terminumfrage_anlegen` | Titel, Termine, Ort, Notiz, Frist, ohne Konto ja/nein | nein, sieht noch niemand |
| `terminumfrage_bearbeiten` | alle Angaben, Termine ergänzen, Termine **ohne** Stimmen entfernen | nein |
| `terminumfrage_antworten` | eigene Antwort setzen oder zurückziehen | nein |
| `terminumfrage_teilen` | in ein Projekt teilen, oder für alle mit dem Link öffnen (`ohne_konto`) | **ja**, Mitglieder werden benachrichtigt bzw. Fremde können antworten |
| `terminumfrage_festlegen` | Termin festlegen oder wieder öffnen | **ja**, Teilnehmende werden benachrichtigt |
| `terminumfrage_loeschen` | ganze Umfrage, oder einzelne Termine **samt Stimmen** | **ja** |

- **Rückfrage nur, wo etwas verloren geht oder andere etwas merken.** Das Gate (`INTERNAL_APPROVAL_REQUIRED_TOOLS`) kennt nur Werkzeugnamen, keine Argumente. Darum liegt das Entfernen von Terminen mit Stimmen beim Löschen und nicht beim Bearbeiten.
- **Teilen nutzt dasselbe Gate** und ruft `shareContentToGroup`; keine neue Aktion im `confirmController`. Das Projekt wird nur unter eigenen Mitgliedschaften gesucht.
- **Regeln stehen in der Werkzeugbeschreibung**, nicht in einem Rezept: Der Loop lädt Rezepte selten von selbst (Messung in `nuudelTools.ts`). Vergangene und unmögliche Daten fängt das Zod-Schema ab, mit `ISO_DAY` aus den nuudel-Werkzeugen.
- **Karte** `SchedulePollToolUI` (Titel, Termine mit Zahlen, „Öffnen“, „Link kopieren“), Vorbild `SiteCreatorToolUI`. Die App zeigt ihre allgemeine Karte.

**Zusammenspiel mit nuudel.** Neue Gruppe `terminumfragen` in `toolScope.ts`, montiert nur mit `state.schedulePollsEntitled` (frisch aus dem Profil, wie `sitesEntitled` in `streamContext.ts:1647`).

- Mit Schalter öffnen „Terminumfrage“, „Doodle“, „Termin finden“ die eigene Gruppe; nuudel öffnet nur noch bei „nuudel“, „dudle“, „Abstimmungslink“, „Umfragelink“.
- **Ohne Schalter bleibt alles wie heute.** Sonst verlören während der Testphase alle Nicht-Admins ihre Terminumfragen über nuudel.
- Dafür dürfen `hint` und `loaderDescription` einer Gruppe von den montierten Werkzeugen abhängen. Heute bekommt nur `loaderDescription` eine Liste, und zwar die der eigenen Gruppe. Auch die Beschreibung von `nuudel_umfrage_anlegen` bekommt eine zweite Fassung.
- **Rezept „Terminumfrage mit nuudel“:** Seine Beschreibung wirbt heute für jede Terminfindung. Mit Schalter fällt es aus dem Rezeptkatalog des Loops (`catalogAssembly.ts`); wer `@nuudel` wählt, bekommt es weiter.
- **Nicht in wiederkehrenden Aufgaben:** Der Schalter wird nur im Chat-Stream gesetzt, ohne Person am Bildschirm gibt es keine Rückfrage.
- **„Immer erlauben“** gilt wie bei Sites auch hier. Eine gelöschte Umfrage liegt danach im Papierkorb, Stimmen auf einzeln entfernte Termine sind weg.

**Register:** `ChatGraph/types.ts` (Flag), `agenticLoop/types.ts` (Zeitlimits, `NEAR_DUPLICATE_EXEMPT_TOOLS`), `packages/chat/src/lib/{toolRegistry,toolResults,toolApproval}.ts` samt Lader, `features/mcp/lib/toolApprovalsApi.ts`, `toolScopeBudget.vitest.ts` (`buildFor` mit Flag).

## 10. MCP

`registerSchedulePollTools` wickelt dieselben sieben Werkzeuge ein (`registerAiTool`, Vorbild `mcp-server/nuudelTools.ts`). Teilen, Festlegen und Löschen verlangen `confirm=true`. Registriert wird nur mit Schalter (`profileMayUseSchedulePolls` in `mcp-server/index.ts`, durchgereicht als Option von `serverFactory.ts`). Lesen braucht `content:read`, alles andere `content:write`, Teilen zusätzlich `groups:write`. Werkzeugliste in `docs/CLAUDE-mcp.md` ergänzen. MCP-Namen sind F0: sie müssen beim ersten Deploy stimmen.

## 11. Benachrichtigungen, Löschen, Datenschutz

- `schedule_poll_answer` an die Eigentümer*in, je Umfrage gebündelt. `schedule_poll_decided` an Teilnehmende mit Konto. Gäste bekommen nichts, sie sehen das Ergebnis über den Link. Kanäle wie bei allen Arten nach den Einstellungen der Person: `answer` in Stufe 2 (nebensächlich), `decided` in Stufe 1 (wichtig, also auch per Mail). Register: `notificationTypeSchema`, `notificationPreferences.ts`, `notificationPreferenceMeta.ts`.
- **Papierkorb** wie überall, der Link ist sofort tot. Register: `database/trash.ts`, `trashRegistry.ts`, `schemas/trash.ts` (F0-Wert), Web `trashKinds.ts` und `invalidateAfterTrashChange.ts`.
- **Löschfrist (mein Vorschlag): 90 Tage nach dem letzten vorgeschlagenen Termin** wird die Umfrage endgültig gelöscht, auch aus dem Papierkorb. Eigener Sweeper, weil der Papierkorb-Purge noch im Probelauf läuft (`APPLY = false`). Sweeper und Papierkorb-Purge nutzen dieselbe Funktion, die auch die Projekt-Freigaben entfernt (`removeAllGroupShares`); die hängen an keinem Fremdschlüssel.
- **Konto gelöscht:** eigene Umfragen und eigene Antworten gehen per Kaskade. Die Projekt-Freigaben nicht: `accountDeletionCleanup.ts` räumt `group_content_shares` heute nicht auf und bekommt dafür einen Schritt.
- **Datenexport** um Umfragen und Antworten ergänzen, `Datenschutz.tsx` um einen Abschnitt mit Gästen, Cookie und Frist. Rechtlich prüfen lassen, bevor der Schalter für alle fällt.
- **Link-Vorschau:** Titel nur bei öffentlichen Umfragen, sonst die allgemeine Karte. Dazu `noindex` für `/termine` in der `$robots_tag`-Map.

## 12. Umsetzung: ein PR, atomare Commits

| # | Commit | Fertig, wenn |
|---|---|---|
| 1 | `docs`: Sprachregelung „Terminumfrage“ in `CLAUDE.md`, dieses Dokument | — |
| 2 | `feat(contracts)`: Schemas, zwei Contracts, Registrierung | Typecheck contracts + shared |
| 3 | `feat(api)`: Migration, Drizzle, `services/schedulePolls/` | `pollResults.vitest.ts`, `schedulePolls.db.vitest.ts` gegen leere Wegwerf-DB |
| 4 | `feat(api)`: Router, Gate, Limiter, Gast-Cookie, Mounts | Router-Tests decken jede Zelle aus Abschnitt 5 ab |
| 5 | `feat(api)`: Papierkorb, Sweeper, Benachrichtigungen, Export, Kontolöschung | `trashReaders`, Sweeper- und Export-Test |
| 6 | `feat(groups)`: Inhaltstyp in Feed, Web und App | Feed-Tests, Typecheck web + mobile, Handoff-Wächter |
| 7 | `feat(web)`: Umfrageseite, Teilen-Dialog, .ics | RTL + axe; Gast, Konto, Eigentümer*in |
| 8 | `feat(web)`: Tab, Liste, Formular, Schalter, Suche | RTL + axe, 375 px |
| 9 | `feat(chat)`: Werkzeuge, Gruppe, nuudel-Abgrenzung, Gate, Karte | Werkzeug-, `toolScope`-, Budget- und Registry-Wächter |
| 10 | `feat(mcp)`: dieselben Werkzeuge | `serverFactory.vitest.ts` mit und ohne Schalter |
| 11 | `feat`: Link-Vorschau, `noindex`, Datenschutz, Doku-Seite | `resolvers`-Test, A11y-Routen |

**Tests, auf die es ankommt**

- Antwort und Termin-Entfernen gleichzeitig: keine Stimme auf einen gelöschten Termin, keine still verlorene.
- Gast-Sicht enthält keine Namen; Cookie einer Umfrage öffnet keine andere.
- `terminumfrage_bearbeiten` lehnt Termine mit Stimmen ab.
- „Terminumfrage“ öffnet mit Schalter die eigene Gruppe, ohne Schalter nuudel.

**Von Hand vor dem Merge:** Dev-Bypass als Eigentümer*in. Der Vite-Proxy meldet jeden Browser an, deshalb läuft der Gast über einen zweiten Vite-Server ohne `VITE_E2E_AUTH_BYPASS`. Dazu Anlegen, Ändern, Teilen und Festlegen einmal ganz im Chat und einmal über MCP.

**Außerhalb des PRs**

- Salt-PR: `/termine/` in den `location` der Link-Vorschau. Ohne ihn fehlt nur die Vorschau.
- API und Web zusammen deployen, den App-Build danach.
- **Später für alle öffnen:** `SCHEDULE_POLLS_ADMIN_ONLY` auf `false`, im Web die Zeile in `adminToolsGate.tsx` und den Menüpunkt „Meetings“ für Nicht-Admins auf den Tab „Termine“ beschränken. „Aufnahmen“ bleibt zu.

## 13. Von mir gesetzt, bitte beim Lesen prüfen

1. Gäste sehen Zahlen, keine Namen (Abschnitt 5).
2. Löschung 90 Tage nach dem letzten Termin (Abschnitt 11).
3. Nur die Eigentümer*in verwaltet, Projektmitglieder antworten (Abschnitt 8).
4. Kein Knopf „Umfrage beenden“: Frist oder Festlegen schließt sie (Abschnitt 4).
5. Anlegen im Chat ohne Rückfrage; Teilen, Festlegen, Löschen mit (Abschnitt 9).
