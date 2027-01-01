# Friends-Seite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aus `/briefing` wird `/friends` mit Groala und Soli über den Karten, und beide Friends werden für alle Angemeldeten geöffnet.

**Architecture:** Die vorhandene Seite wird umgebaut, nicht verdoppelt. Der Server sagt, ob ein Friend an ist; die Kacheln speichern über `useFriendSettings`, denselben Hook wie der Dialog. Entwürfe gehen über die vorhandenen Composer-Entwürfe je Thread. Ein Hook steuert alle Bewegungen, die Figur zeigt nur eine Pose.

**Tech Stack:** React 19, Tailwind v4, TanStack Query, ts-rest, `@gruenerator/ui`, Express 5, Postgres, Vitest (RTL, MSW, axe).

**Spec:** `docs/superpowers/specs/2027-01-01-friends-seite-design.md`. Entwurf: Artefakt `92e62513-6a1c-406c-ac41-f35367577ab1`, Dateien `project/Klassisch.dc.html`, `Groala3D.dc.html`, `Soli3D.dc.html`, `friends.css`, `friends3d/*.webp`.

## Global Constraints

- Nur in diesem Worktree arbeiten, Branch `feat/friends-seite`. Nie `git stash`, nie `git checkout -- <datei>`.
- Ein PR, je Aufgabe ein Commit. Commits und PR englisch, Conventional, Subject klein, **keine** Attributionszeilen. Oberfläche, Kommentare und Doku deutsch.
- F0/F1, nicht umbenennen: Friend-Ids `social`/`assistenz`, Karten-Ids, Favoriten-Id `briefing`, `/api/friends`, `briefing_lesen`.
- „Tagesbriefing“ bleibt der Name von Groalas Nachricht.
- Farben nur über `dashboardTokens.css` (`.dashboard-neutral`); Überschriften Raleway, nie GrueneType. Breakpoints der Seite: 760 px und 1100 px.
- Keine neuen Einstellungen, keine Änderung an der nativen App, `?land=` bleibt, wie es ist.
- Checks paketweise und nacheinander, nie `pnpm run ci`. Datenbanktests nur gegen eine Wegwerf-Datenbank (Aufgabe 1), nie gegen die Dev-Datenbank.
- Vor Komponententests `apps/web/CLAUDE-testing.md` lesen, vor Farb- und ARIA-Arbeit `docs/CLAUDE-a11y.md`.

## Review Focus

1. **Soli nach Monaten wieder einschalten:** Der Chat ist alt, trotzdem muss der nächste Takt die Person aufnehmen. → Aufgabe 1
2. **Im Friend-Chat steht schon ein angefangener Text:** Er bleibt erhalten, die Person erfährt es. → Aufgabe 2
3. **`/api/friends` fällt aus oder liefert keine Friends:** Die Karten bleiben nutzbar; bei leerer Liste (Greendesk, Rücknahme) stehen weder Kacheln noch Fehler noch „Groala dazu fragen“. → Aufgaben 5 und 6
4. **Schnelles Umschalten in der Kachel, während gespeichert wird:** Der letzte Klick gilt, ein Fehler stellt den alten Wert wieder her und meldet sich. → Aufgabe 5
5. **Der Routen-Fallback liegt im Entry-Bundle:** Er darf weder Bilder noch Einstellungen hineinziehen. → Aufgabe 6

---

### Task 1: Server – Soli stimmt mit seinem Schalter überein

**Files:**
- Create: `apps/api/services/friends/friendRhythm.ts`; Modify: `friendRuntimes.ts` (liest den Rhythmus von dort)
- Modify: `apps/api/services/friends/friendSettings.ts` (Ende von `saveFriendSettings`)
- Modify: `apps/api/services/friends/friendThread.ts` (`listFriendSummaries`)
- Modify: `apps/api/routes/friends/friendsContractRouter.ts` (`settingsBody`)
- Modify: `apps/api/services/friends/friendWorker.ts` (`dueOccasionRuns`, Kopfkommentar)
- Test: `friendPrefs.db.vitest.ts`, `friendRuns.db.vitest.ts`, `friendOpened.db.vitest.ts` im selben Ordner

**Interfaces:**
- Produces: `proactive` in `friends.list` und `friends.settings` heißt „meldet sich wirklich“. `friendRhythm.ts` exportiert `FRIEND_RHYTHM: Record<FriendId, 'occasion' | 'daily'>` (`social` = `occasion`, `assistenz` = `daily`; eigene Datei, damit kein Importzyklus über die Compose-Module entsteht) und `friendIsOn(friendId: FriendId, proactive: boolean, hasThread: boolean): boolean` (bei `occasion` nur mit Chat, sonst `proactive`).

- [ ] **Step 1: Abhängigkeiten und Wegwerf-Datenbank**

```bash
pnpm install --filter "@gruenerator/web..." --filter "@gruenerator/api..." --frozen-lockfile --ignore-scripts --prefer-offline
docker run --rm -d --name friends-test-pg -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:17
export MIGRATIONS_TEST_DATABASE_URL=postgresql://postgres:test@localhost:55432/postgres
```

- [ ] **Step 2: Fehlende Tests schreiben**

`friendPrefs.db.vitest.ts` (USER für diesen Block `is_admin = true`):

```ts
it('legt Solis Chat beim Einschalten an, genau einen', async () => {
  await saveFriendSettings({ id: USER }, 'social', { proactive: true });
  await saveFriendSettings({ id: USER }, 'social', { proactive: true });
  expect(await threadCount('social')).toBe(1);
});
it('legt ohne Einschalten keinen Chat an, für Groala auch beim Einschalten nicht', async () => {
  await saveFriendSettings({ id: USER }, 'social', { tone: 'knapp' });
  await saveFriendSettings({ id: USER }, 'assistenz', { proactive: true });
  expect(await threadCount('social')).toBe(0);
  expect(await threadCount('assistenz')).toBe(0);
});
```

`friendOpened.db.vitest.ts`, mit einer Person ohne Chats:

```ts
it('nennt Soli erst mit Chat eingeschaltet', async () => {
  const on = async () => (await listFriendSummaries(FRESH, ['social']))[0]!.proactive;
  expect(await on()).toBe(false);
  await ensureFriendThread(FRESH, 'social');
  expect(await on()).toBe(true);
});
```

`friendRuns.db.vitest.ts`; `oldThread()` setzt `chat_threads.created_at` auf vor 30 Tagen, `afterEach` stellt es zurück:

```ts
it('lässt einen vergessenen Chat in Ruhe', async () => {
  await oldThread();
  expect(await isDue()).toBe(false);
});
it('zählt das Öffnen einer Nachricht als Aktivität', async () => {
  await oldThread();
  await openedRun(3); // friend_runs: day vor 3 Tagen, posted, opened_at vor 3 Tagen
  expect(await isDue()).toBe(true);
  await openedRun(15); // ersetzt die Zeile
  expect(await isDue()).toBe(false);
});
it('nimmt auf, wer nach langer Zeit wieder einschaltet', async () => {
  await oldThread();
  await updateFriendPrefs(USER, 'social', { proactive: true });
  expect(await isDue()).toBe(true);
});
```

- [ ] **Step 3: Lauf, erwartet FAIL**

Run: `cd apps/api && npx vitest run services/friends/friendPrefs.db.vitest.ts services/friends/friendOpened.db.vitest.ts services/friends/friendRuns.db.vitest.ts`
Expected: die neuen Tests rot, außer „lässt einen vergessenen Chat in Ruhe“. Kein Test „skipped“ (sonst fehlt die Variable).

- [ ] **Step 4: Umsetzen**
  - `saveFriendSettings`: nach `updateFriendPrefs`, wenn `patch.proactive === true` und `FRIEND_RHYTHM[friendId] === 'occasion'`, `await ensureFriendThread(user.id, friendId)`.
  - `listFriendSummaries` und `settingsBody` geben `friendIsOn(...)` statt `prefs.proactive` aus. `settingsBody` fragt den Chat über `findFriendThread` ab. `getFriendPrefs` bleibt roh.
  - `dueOccasionRuns`: zwei weitere `OR EXISTS` mit derselben Frist `ACTIVE_DAYS`: `friend_runs.opened_at` und `friend_prefs.updated_at`, je über `user_id` und `friend_id`.

- [ ] **Step 5: Lauf, erwartet PASS**

Run: Befehl aus Step 3, dann `npx vitest run services/friends routes/friends`, dann `pnpm --filter @gruenerator/api typecheck`.

- [ ] **Step 6: Commit** – `fix(friends): keep soli's switch and its runs in step`

---

### Task 2: Entwurf im Friend-Chat und gemeinsames Öffnen

**Files:**
- Modify: `packages/chat/src/lib/composerDrafts.ts`, `packages/chat/src/index.ts`
- Create: `apps/web/src/features/friends/useOpenFriendChat.ts`
- Modify: `apps/web/src/components/layout/Sidebar/FriendsSidebarSection.tsx` (lokale `open`-Mutation ersetzen)
- Test: `packages/chat/src/lib/composerDrafts.vitest.tsx`, `packages/chat/src/hooks/useComposerDraftPersistence.vitest.tsx`, `apps/web/src/features/friends/useOpenFriendChat.vitest.tsx`

**Interfaces:**
- Produces: `offerDraft(remoteId: string, text: string): boolean` aus `@gruenerator/chat`; `false` = es stand schon ein Entwurf dort, nichts geändert.
- Produces: `useOpenFriendChat(): { open: (friendId: FriendId, draft?: string) => void; isPending: boolean }`.

- [ ] **Step 1: Fehlende Tests schreiben**

```ts
// composerDrafts.vitest.tsx
it('offerDraft legt einen Entwurf nur in einen leeren Thread', () => {
  expect(offerDraft('a', 'Vorschlag')).toBe(true);
  expect(loadDraft('a')).toBe('Vorschlag');
  saveDraft('b', 'Mein Text');
  expect(offerDraft('b', 'Vorschlag')).toBe(false);
  expect(loadDraft('b')).toBe('Mein Text');
});
```

In `useComposerDraftPersistence.vitest.tsx`: `it('setzt ein Angebot beim erneuten Öffnen desselben Threads ein')` – thread-a offen, `DraftPersistence` aushängen, `offerDraft('thread-a', 'Vorschlag')`, wieder einhängen → Composer-Text `'Vorschlag'`, `run` des Modell-Adapters nie gerufen.

`useOpenFriendChat.vitest.tsx` (MSW `POST */friends/:friendId/thread`, LandingProbe für den Pfad):
  - öffnet `/chat/soli-abc123` und legt den Entwurf unter der `threadId` ab;
  - mit vorhandenem Entwurf: bleibt erhalten, Toast „Im Chat steht noch ein Text von dir.“, Chat öffnet trotzdem;
  - Antwort 500: kein Seitenwechsel, kein Entwurf, Toast „Der Chat ließ sich nicht öffnen.“

- [ ] **Step 2: Lauf, erwartet FAIL**

Run: `cd packages/chat && npx vitest run src/lib/composerDrafts.vitest.tsx src/hooks/useComposerDraftPersistence.vitest.tsx` und `cd apps/web && npx vitest run src/features/friends`
Expected: FAIL, `offerDraft`/`useOpenFriendChat` fehlen.

- [ ] **Step 3: Umsetzen.** Der Hook übernimmt die Mutation der Seitenleiste unverändert (`friends.thread` → `FRIENDS_LIST_KEY` invalidieren → `buildChatThreadSlug`) und ruft `offerDraft` vor dem Navigieren. Verwendet die vorhandene Methode und den Pfad aus `friendsContract`. Die Seitenleiste nutzt danach den Hook und behält ihr `onNavigate`. `AutoMessageSender` und `chatStore` bleiben unverändert.

- [ ] **Step 4: Lauf, erwartet PASS** – Befehle aus Step 2 und `npx vitest run src/components/layout/Sidebar` in `apps/web`.

- [ ] **Step 5: Commit** – `feat(friends): open a friend chat with a prepared draft`

---

### Task 3: Bedienelemente der Einstellungen teilen

**Files:**
- Modify: `apps/web/src/features/settings/friends/friendControls.tsx`, `AssistenzSettings.tsx`, `apps/web/src/features/settings/tabs/GrueneratorFriendsSettings.tsx`
- Modify: `packages/shared/src/settings/friendSettingsText.ts`, `packages/shared/src/hooks/index.ts`
- Test: `packages/shared/src/settings/friendSettingsText.vitest.ts`

**Interfaces:**
- Produces aus `friendControls.tsx`: `TextSetting` (aus dem Tab verschoben, gleiche Props), `WeekdayPicker({ value: number[], disabled, onChange: (next: number[]) => void })`, `PlatformPicker({ value: FriendPlatform[], ariaLabel, onChange })`. `HourSelect` bekommt `className?: string`.
- Produces aus `@gruenerator/shared/hooks`: `friendGlance(settings: FriendSettingsResponse): { when: string; what: string; delivery: string }`, die Kurzwerte rechts in den Bereichen.

- [ ] **Step 1: Fehlenden Test schreiben**

```ts
const groala = { friendId: 'assistenz', proactive: true, weekdays: [1, 2, 3, 4, 5], runHour: 7,
  readBoards: true, readCalendar: true, lagebild: true, partyNews: true, recap: true,
  tone: 'locker', push: true, email: false /* übrige Felder laut Schema */ };
expect(friendGlance(groala)).toEqual({ when: 'Mo–Fr, ab 7 Uhr', what: 'Alles', delivery: 'Locker · Push' });
expect(friendGlance({ ...groala, lagebild: false }).what).toBe('Boards, Kalender +2');
expect(friendGlance({ ...groala, readBoards: false, readCalendar: false, lagebild: false }).what).toBe('Grüne, Rückblick');
expect(friendGlance({ ...groala, /* alle fünf false */ }).what).toBe('Nichts gewählt');
expect(friendGlance({ ...groala, proactive: false }).delivery).toBe('Locker');
// Soli: runHour null, postsFor null, account null, sharepic true
expect(friendGlance(soli)).toEqual({ when: 'Ab 8 Uhr', what: 'Aus deinen Rollen', delivery: 'Locker · Sharepic' });
expect(friendGlance({ ...soli, account: '@gruene_hennef' }).what).toBe('@gruene_hennef');
```

Kurznamen in Reihenfolge: Boards, Kalender, Lage, Grüne, Rückblick. Ohne `runHour` gilt `FRIEND_RUN_HOURS[id].start`. Mail erscheint als „Mail“.

- [ ] **Step 2: Lauf, erwartet FAIL** – `cd packages/shared && npx vitest run src/settings/friendSettingsText.vitest.ts`
- [ ] **Step 3: Umsetzen.** Beim Verschieben ändert sich am Dialog nichts Sichtbares; die Regeln „mindestens ein Tag“ und „mindestens eine Plattform“ wandern in die Picker.
- [ ] **Step 4: Lauf, erwartet PASS** – dazu unverändert grün: `cd apps/web && npx vitest run src/features/settings`
- [ ] **Step 5: Commit** – `refactor(friends): share the setting controls`

---

### Task 4: Figuren und Bewegung

**Files:**
- Create: `apps/web/src/assets/friends/*.webp` (15 Dateien, Namen wie im Entwurf: `groala-{ruhe,blinzelt,winkt,jubelt,schaut,kopf,schlaeft}`, `soli-{ruhe,blinzelt,winkt,jubelt,huepft,pinsel,flagge,zu}`)
- Create in `apps/web/src/features/friends/`: `friendPoses.ts`, `FriendFigure.tsx`, `friendFigure.css`, `useFriendMotion.ts`
- Test: `friendPoses.vitest.ts`, `useFriendMotion.vitest.tsx`

**Interfaces:**
- Produces: `type FriendPose` (Union der Namen oben); `friendPose(args: { friendId; off: boolean; cheering: boolean; gesture: FriendPose | null; open: boolean; hover: boolean; day: string }): FriendPose` mit `day` als `YYYY-MM-DD` in Europe/Berlin.
- Produces: `<FriendFigure friendId pose className? />`, immer `aria-hidden`, kein Button.
- Produces: `useFriendMotion({ on, paused, tilesRef, cardRefs }): { gesture: { friendId; pose } | null; peek: { card: BriefingCardId; friendId; leaving: boolean } | null; dismissPeek(): void; greet(card: BriefingCardId): void }` mit `on: Record<FriendId, boolean>` und `cardRefs: RefObject<Partial<Record<BriefingCardId, HTMLElement | null>>>`.

- [ ] **Step 1: Bilder holen** mit `read_file` (`paths`) aus dem Artefakt. Prüfung: 15 Dateien, SHA-256 wie in `list_files`.

- [ ] **Step 2: Fehlende Tests schreiben**

```ts
// friendPoses: Vorrang aus > jubeln > Geste > Einstellungen offen > Maus > Ruhe
expect(friendPose({ ...base, friendId: 'assistenz', off: true, cheering: true })).toBe('schlaeft');
expect(friendPose({ ...base, friendId: 'social', off: true })).toBe('zu');
expect(friendPose({ ...base, friendId: 'assistenz', open: true, hover: true })).toBe('schaut');
expect(friendPose({ ...base, friendId: 'social', open: true })).toBe('pinsel');
expect(friendPose({ ...base, friendId: 'social', day: '2027-05-09' })).toBe('flagge');
expect(friendPose({ ...base, friendId: 'assistenz', day: '2027-05-09' })).toBe('ruhe');
```

`useFriendMotion.vitest.tsx` mit Fake-Timern und `Math.random = 0.5`:
  - erste Geste nach 45–80 s, danach ist der andere Friend dran; ist nur einer an, immer dieser;
  - nichts nach 10 min bei `prefers-reduced-motion`, `paused`, `document.hidden`, beide aus;
  - Scrollen oder Tippen verschiebt die Geste (4 s Ruhe nötig) und lässt eine hervorlugende Figur gehen;
  - Hervorlugen frühestens nach 200 s und nur, wenn `tilesRef` oben aus dem Bild ist; 3 s da, 260 ms `leaving`, dann `null`; nächstes nach 240 s;
  - `greet('keywords')` zeigt Soli einmal am Tag (`localStorage` `gruenerator:friends-begruesst` = Tag), beim zweiten Aufruf nichts;
  - nach `unmount` laufen keine Timer (`vi.getTimerCount() === 0`).

- [ ] **Step 3: Lauf, erwartet FAIL** – `cd apps/web && npx vitest run src/features/friends`

- [ ] **Step 4: Umsetzen.** Werte aus dem Entwurf:
  - Zeiten: Blinzeln alle 8–14 s für 140 ms, nur in Ruhe (in `FriendFigure`, aus bei `prefers-reduced-motion` und verstecktem Tab); Gesten `huepft` 900, `winkt` 2200, sonst 3600 ms; Jubeln 1300 ms.
  - Gesten: Groala `winkt|kopf|schaut`, Soli `winkt|huepft|pinsel`, nie zweimal dieselbe.
  - Wer hinter welcher Karte: `keywords`, `trends` Soli; die übrigen vier Groala.
  - Lage je Pose (left/width in %): Groala ruhe+blinzelt 6.92/88.66, winkt 3.53/87.28, jubelt 6.57/87.97, schaut 12.09/79.25, kopf 6.5/85.06, schlaeft 3.46/95.99. Soli ruhe+blinzelt+zu 19.53/70.29, winkt 17.71/75.31, jubelt 9.07/87.45, huepft 3.14/73.5, pinsel -2.44/100, flagge 20.29/104.04.
  - Keyframes (`feder` .42s, `hop3` .85s, „zzz“, `lug*`, `pfote*`) aus `friends.css` und `Klassisch.dc.html` übernehmen, Farben durch Tokens ersetzen. Alles in `@media (prefers-reduced-motion: no-preference)`.
  - Zuerst lädt nur die Ruhepose (bzw. Schlafpose), die übrigen nach dem ersten Rendern über `requestIdleCallback` mit `setTimeout`-Rückfall.

- [ ] **Step 5: Lauf, erwartet PASS** – Befehl aus Step 3.
- [ ] **Step 6: Commit** – `feat(friends): add the 3d figures and their motion`

---

### Task 5: Kacheln

**Files:**
- Create in `apps/web/src/features/friends/`: `FriendTiles.tsx` (Laden, Ausfall, Anordnung), `FriendTile.tsx` (Hülle, Figur, Schalter, „Mehr“), `FriendTileSections.tsx` (Bereiche je Friend)
- Test: `FriendTiles.vitest.tsx`

**Interfaces:**
- Consumes: `useFriends`, `useFriendSettings`, `friendGlance`, Bedienelemente (Aufgabe 3), `useOpenFriendChat` (2), `FriendFigure`, `friendPose` (4).
- Produces: `<FriendTiles ref onOpenChange={(open: boolean) => void} gesture={...} />`. Ohne Friends vom Server rendert es `null`.

- [ ] **Step 1: Fehlende Tests schreiben** (MSW wie in `FriendsSidebarSection.vitest.tsx`)
  - zeigt beide Kacheln mit diesen Sätzen, wörtlich: „Groala liest die Nachrichten und behält im Blick, was bei dir ansteht. Morgens bekommst du daraus dein Tagesbriefing.“ und „Soli kennt die Posts der Grünen und weiß, was gerade läuft. Gibt es einen Anlass zum Posten, bekommst du eine Nachricht.“;
  - Schalter heißen „Tagesbriefing“ und „Meldet sich von selbst“; Einschalten sendet `{ proactive: true }`, bei Groala folgt danach `requestFriendVisitNow`, bei Soli nicht;
  - „Mehr“ (`aria-expanded`, Name „Mehr Einstellungen für Groala“) zeigt drei Bereiche; ein zweiter schließt den ersten; „Alle Einstellungen“ ruft `openSettings('friends')`;
  - jede Zeile sendet ihr Feld: Wochentage, Uhrzeit, `readBoards`, `readCalendar`, `lagebild`, `partyNews`, `recap`, `tone`, `push`, `email`; Soli `runHour`, `anniversaries`, `postsFor`, `account`, `platforms`, `tone`, `sharepic`, `email` (`it.each`);
  - letzter Wochentag und letzte Plattform lassen sich nicht abwählen;
  - ausgeschaltet: „Ton und Zustellung“ und bei Soli „Worum es geht“ bedienbar, „Wann“ und „Was drin steht“ gesperrt;
  - `pausedReason: 'failures'`: „Pausiert“ und „Das Nachsehen ist mehrmals fehlgeschlagen.“; Wiedereinschalten möglich;
  - ohne verbundenen Kalender: Schalter gesperrt, Hinweis „Noch kein Kalender verbunden“;
  - zwei schnelle Klicks bei langsamer Antwort enden beim letzten Wert; Antwort 500 stellt den alten Wert her und meldet „Die Einstellung konnte nicht gespeichert werden.“;
  - Laden: zwei Platzhalter (`aria-busy`); Antwort 500: „Groala und Soli sind gerade nicht erreichbar.“ und „Nochmal versuchen“ lädt neu; leere Liste: nichts;
  - axe ohne Befund, zu und offen.

- [ ] **Step 2: Lauf, erwartet FAIL** – `cd apps/web && npx vitest run src/features/friends/FriendTiles.vitest.tsx`
- [ ] **Step 3: Umsetzen.** Die Kachel lädt ihre Einstellungen mit der Seite, der Schalter folgt `settings.proactive`. Klick auf die Figur öffnet „Mehr“; das ist nur für die Maus, die Tastatur nutzt den Knopf. Maße, Abstände und Umbruch aus `Klassisch.dc.html` (`.kach`, `.k`, `.ab`, `.ac`, `.fuss`), Klassen aus `dashboardStyles.ts`. Gedimmte Bereiche über Textfarbe, nicht über `opacity` (Kontrast).
- [ ] **Step 4: Lauf, erwartet PASS** – Befehl aus Step 2.
- [ ] **Step 5: Commit** – `feat(friends): add the groala and soli tiles`

---

### Task 6: Seite, Pfad, Namen

**Files:**
- Modify in `apps/web/src/`: `features/monitor/briefing/{BriefingView,BriefingCard,NewsCard,SignalCards,BriefingSkeleton}.tsx`, `features/monitor/pages/{MonitorBriefingPage,MonitorTopicPage}.tsx`, `components/dashboard/DashboardPage.tsx`, `config/{routes.ts,sidebarFavouritesConfig.ts}`, `features/notebook/wissen/HeadlineSlider.tsx`, `features/workplace/components/ArbeitenSections.tsx`
- Create: `features/friends/FriendsTitle.tsx` (Überschrift mit Unterstreichung), `features/friends/ThemeSwitch.tsx`, `features/friends/cardDrafts.ts`
- Modify: `apps/web/tests/e2e/a11yRoutes.ts`, `apps/web/tests/smoke/bundle-init.spec.ts`
- Test: `MonitorBriefingPage.vitest.tsx`, `config/routeRedirects.vitest.tsx`, `Sidebar.vitest.tsx`, `SidebarMoreMenu.vitest.tsx`, `features/friends/cardDrafts.vitest.ts`

**Interfaces:**
- Consumes: `FriendTiles`, `useFriendMotion`, `useOpenFriendChat`, `useFriends`.
- Produces: `cardDraft(card: BriefingCardId, items: string[]): string`; `NewsCard` bekommt `collapsed?: number` (Standard 3, Länderansicht unverändert), `BriefingCard` bekommt `ask?: { label: string; onClick: () => void }`; `DashboardPage` bekommt `neutral?: boolean`.

- [ ] **Step 1: Fehlende Tests schreiben**

```ts
// cardDrafts.vitest.ts – höchstens drei Begriffe
expect(cardDraft('themen', ['Klima', 'Verkehr'])).toBe('Was steckt hinter den Meldungen zu Klima und Verkehr von heute?');
expect(cardDraft('wichtig', ['A', 'B', 'C', 'D'])).toBe('Was steckt hinter diesen Meldungen: „A“, „B“ und „C“?');
expect(cardDraft('keywords', ['kuba', 'israel', 'usa', 'tote'])).toBe('Mach mir einen Vorschlag für einen Post zu kuba, israel oder usa.');
```

`gruene` und `landesverbaende` wie `wichtig`, `trends` wie `keywords`.

`routeRedirects.vitest.tsx`, mit `routes` gerendert:

```ts
it.each([
  ['/briefing?karte=keywords&locale=at', '/friends', '?karte=keywords&locale=at'],
  ['/briefing?land=hessen', '/friends', '?land=hessen'],
  ['/trends', '/friends', '?karte=trends'],
  ['/watcher', '/friends', '?karte=gruene'],
  ['/feed', '/friends', '?karte=landesverbaende'],
  ['/experiments/monitor/themen', '/friends', '?karte=themen'],
])('%s → %s%s', …);
```

`MonitorBriefingPage.vitest.tsx` anpassen und ergänzen:
  - `h1` „Grünerator Friends“; kein „die Nachrichten.“, kein „Stand …“ (die Leitsatz-Tests der bundesweiten Seite entfallen, die der Länderansicht bleiben);
  - Meldungen zeigen eingeklappt zwei, offen fünf von fünf; Länderansicht weiter drei;
  - offene Themen-Karte hat „Groala dazu fragen“, offene Keywords-Karte „Mit Soli posten“, eingeklappt keine; Klick öffnet den Chat des richtigen Friends mit dem Entwurf;
  - nennt der Server den Friend nicht oder ist die Karte leer, fehlt der Knopf;
  - `/api/friends` 500: alle sechs Karten da; Länderansicht ohne Kacheln; Österreich ohne „Landesverbände“;
  - Schalter „Dunkelmodus“ (`role="switch"`) wechselt `aria-checked`;
  - axe ohne Befund mit Kacheln.

Dazu ein Quelltext-Wächter im selben Test: `BriefingSkeleton.tsx` importiert nichts aus `features/friends` außer `FriendsTitle` und nichts aus `assets/friends` oder `features/settings`.

Seitenleiste: erwarteter Name „Friends“ statt „Briefing“.

- [ ] **Step 2: Lauf, erwartet FAIL** – `cd apps/web && npx vitest run src/features/monitor src/features/friends src/config src/components/layout/Sidebar`

- [ ] **Step 3: Umsetzen**
  - Route `/friends` mit Titel „Friends“, `sidebarOnly` und `BriefingSkeleton`; `/briefing` über `createRedirect('/friends')`; `briefingRedirect(card)` zielt auf `/friends`. `withAuthRequired`-Titel „Friends“.
  - `DashboardPage neutral` setzt `dashboard-neutral`; `/umfragen` und die Länderansicht bleiben ohne.
  - `useFriendMotion` läuft in der bundesweiten Seite; `paused`, solange eine Kachel offen ist. Jede Karte bekommt eine Hülle für die hervorlugende Figur; die Karte selbst bleibt unverändert.
  - Karten gleich hoch wie im Entwurf: erste Reihe mindestens 322 px, zweite 405 px, unter 1100 px ohne Mindesthöhe.
  - `ThemeSwitch` nutzt `useDarkMode`.
  - Seitenleiste „Friends“ → `/friends` (Id `briefing` bleibt, Icon aus den vorhandenen Shell-Icons), Slider-Titel „Friends“, Workplace-Link „Zu den Friends“, `MonitorTopicPage` → `/friends?karte=themen`, Testlisten `/friends`.
  - `git grep -n "'/briefing" -- apps/web` nennt danach nur die Weiterleitung und Tests.

- [ ] **Step 4: Lauf, erwartet PASS** – Befehl aus Step 2, dann `npx vitest run src/features/notebook src/features/workplace src/features/global-search`, `pnpm --filter @gruenerator/web typecheck`, `npx eslint` auf die geänderten Dateien.
- [ ] **Step 5: Commit** – `feat(friends): turn the briefing page into the friends page`

---

### Task 7: Messen, öffnen, dokumentieren

**Files:**
- Modify: `apps/api/services/friends/friendAccess.ts`, bei Bedarf `friendWorker.ts` (`FRIEND_QUEUES.social`)
- Modify: `friendAccess.vitest.ts`, `friendRuns.db.vitest.ts`, `routes/friends/friendsAccess.vitest.ts`
- Modify: `apps/web/src/components/pages/Impressum_Datenschutz_Terms/Datenschutz.tsx`
- Modify: `docs/CLAUDE-naming.md`, `CLAUDE.md`, betroffene Seiten unter `documentation/docs/`

- [ ] **Step 1: Messen.** Soli: zehn erzwungene Läufe lokal (`friends.run` mit `force`, je fünf mit und ohne Sharepic), Mittelwert `t` in Sekunden. Groala: `cd apps/api && npx tsx evals/friends/measureBriefingThroughput.ts --users=1000 --model-ms=5000`, erwartet höchstens 30 Minuten. Zahlen in den PR-Text.
- [ ] **Step 2: Warteschlange setzen.** 25 Läufe müssen in 10 Minuten passen: `concurrency = ceil(t * 25 / 600)`. Liegt das Ergebnis über 4, nicht weiter erhöhen, sondern Moritz die Zahl nennen.
- [ ] **Step 3: Fehlende Tests schreiben.** `friendAccess.vitest.ts`: „öffnet beide Friends für alle“ (`canUseFriend` ohne Admin-Rechte `true` für beide). Die vorhandenen Prüfungen der Admin-Sperre bleiben; sie setzen `FRIEND_ACCESS` in `beforeEach` auf `'admins'` und danach zurück. Neu in `friendsAccess.vitest.ts`, bei offenem Zugang und ohne Admin-Rechte: `run` mit `force: true` ruft `runFriendProactive` mit `{ force: false }`, die Auswertungs-Routen verweigern weiter.
- [ ] **Step 4: Lauf, erwartet FAIL** – `cd apps/api && npx vitest run services/friends routes/friends`, rot ist „öffnet beide Friends für alle“.
- [ ] **Step 5: `FRIEND_ACCESS` auf `'alle'` für beide**, Lauf erwartet PASS.
- [ ] **Step 6: Datenschutztext.** Gegen den Code prüfen, was Groala und Soli lesen und speichern (Boards, Projekte, Wolke-Ordner, Kalender, `friend_runs`, `friend_signals`), fehlende Punkte ergänzen, Stand-Datum setzen. **Moritz gibt den Text frei, bevor gemergt wird.**
- [ ] **Step 7: Doku.** „Briefing“ → „Friends“ in `docs/CLAUDE-naming.md`, dort auch der Zugang; `CLAUDE.md` nur, wo es den alten Pfad oder „vorerst nur Instanz-Admins“ nennt; Nutzerdoku auf Name und Pfad. `git grep -nE "nur (für )?Instanz-Admins" -- CLAUDE.md docs | grep -i friend` ist danach leer.
- [ ] **Step 8: Abnahme im Dev-Bypass** nach der Liste im Design, mit einer Person ohne Admin-Rechte: hell, dunkel, 390 px, 1100 px, Österreich, reduzierte Bewegung. Screenshots an Moritz.
- [ ] **Step 9: Abschluss-Checks nacheinander:** `pnpm check:internal`, `pnpm check:overlays`, `pnpm check:lookbehind`, Typecheck/Lint/Test je für `api`, `web`, `chat`, `shared`, `pnpm format:check`. Danach `docker stop friends-test-pg`.
- [ ] **Step 10: Commit** – `feat(friends): open groala and soli to everyone`. Dann ein PR (kein Draft). Im Text: API und Web zusammen ausliefern; Rücknahme über `FRIEND_ACCESS`; eine Woche `friends` und `briefing` in der Nutzung beobachten.
