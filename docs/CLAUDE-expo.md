# Expo & React Native Reference

> Referenced from `CLAUDE.md`. Load Expo skills when working on `apps/mobile` or `apps/docs-expo`.
>
> **Testing `apps/mobile`: see [apps/mobile/CLAUDE-testing.md](../apps/mobile/CLAUDE-testing.md).**
> Three lanes (Vitest logic, jest-expo components, Maestro E2E) with the
> version pins and config constraints that are not obvious from the outside.

## Expo SDK 59 (Current, beta)

`apps/mobile` runs the **Expo SDK 59 beta** (React Native 0.89, React 19.3). What bit us in the upgrade from 58:

- **`SectionList.scrollToLocation` counts rows after the section header** (RN 0.89): `itemIndex: 0` is now the first row, `-1` the header. A mocked `scrollToLocation` does not notice; `ParteitagGrid.test.tsx` lets the real list resolve the index.
- **`TextInput.blurOnSubmit` is gone**: `submitBehavior` (`'blurAndSubmit'`, `'newline'`).
- **Raise `version` in `app.json` with every SDK upgrade.** `runtimeVersion` follows the app version, so the same version would offer the new bundle over the air to binaries that carry the old native code.
- **`@react-native-async-storage/async-storage` stays on 2.2.0**: 2.2.1 was published without provenance and `trustPolicy: no-downgrade` refuses it. `expo-doctor` reports the mismatch.
- **Android uses OkHttp 5** by default; the way back is `android.useOkHttp5: false` in `expo-build-properties`.
- **Deprecated, removed in SDK 60**: `expo-file-system/legacy` (still used in `services/openFile.ts`).

### From the upgrade to SDK 58

- **Strict TypeScript API (RN 0.87+)**: refs take instance types (`useRef<TextInputInstance>`, `ScrollViewInstance`, `ViewInstance`), not the component (`useRef<TextInput>`). `TextInputSelectionChangeEventData` is now `TextInputSelectionChangeEvent`. List slots (`ListFooterComponent`, `renderItem`) and handlers like `onLongPress` take `undefined`, not `null`. Deep imports from `react-native/Libraries/*` are type errors — don't reach for the `react-native-legacy-deep-imports` condition, it goes away after 0.88.
- **Third-party class components** typed against removed RN types no longer count as JSX components: `react-native-webview` 14 (use `components/common/WebView.ts`) and `@react-native-masked-view/masked-view` (cast in `ShimmerText.tsx`). Drop the casts when upstream fixes the declarations.
- **expo-router 58** forked the navigation core: `navigation.addListener('beforeRemove')` is gone (use `usePreventRemove` from `expo-router` — its `repeat()` lifts the block and replays the action), `Stack.Screen initialParams` is gone (the notebook anchor gets its id from `NotebookIdContext`), `useLocalSearchParams()` values can be `undefined`, and the iOS header is transparent by default.
- **`File.write()` is async** in expo-file-system 58; we use `File.writeSync()` where the old synchronous behaviour matters.
- **Tests**: jest 30 + `@testing-library/react-native` 14 — `render`, `renderHook`, `fireEvent`, `act`, `rerender` return Promises and the `UNSAFE_*ByType` queries are gone. See [apps/mobile/CLAUDE-testing.md](../apps/mobile/CLAUDE-testing.md).
- **Android R8** is on by default in release builds (we already had `enableMinifyInReleaseBuilds: true`); a library using reflection needs keep rules in `expo-build-properties` → `extraProguardRules` (see the livekit entry in `app.json`).
- **Release-age gate**: `minimumReleaseAge` in `pnpm-workspace.yaml` (3 days) holds back fresh Expo patches. `expo-doctor` then reports "patch version mismatches" for packages released in the last 3 days — expected, not a bug.

### Upgrading SDK

```bash
cd apps/mobile  # or apps/docs-expo
npx expo install expo@^<version>.0.0 --fix
# Then manually: react/react-dom are excluded from `expo install` — pin them to
# the exact version the SDK ships (CLAUDE.md › Expo Apps), and move the
# `@expo/dom-webview` override in pnpm-workspace.yaml with the SDK.
# Rename patches/expo@<old>.patch and its patchedDependencies key; check that
# it still applies (`git apply --check` inside the unpacked tarball).
# Delete android/ and ios/ dirs (CNG regenerates them)
npx expo-doctor@latest  # Verify
```

## expo-file-system (SDK 58)

`expo-file-system` uses a **class-based API** (`File`, `Directory`, `Paths`). The legacy function-based API (`cacheDirectory`, `writeAsStringAsync`, `EncodingType`) is deprecated and throws at runtime — use `expo-file-system/legacy` only as a last resort.

```tsx
import { File, Directory, Paths } from 'expo-file-system';

// Write bytes to cache
const file = new File(Paths.cache, 'export.pdf');
file.writeSync(new Uint8Array(buffer)); // accepts string or Uint8Array
await file.write('Hello, world!'); // async since SDK 58; string defaults to UTF-8

// Read
const text = file.textSync(); // sync
const text2 = await file.text(); // async
const bytes = await file.bytes(); // Uint8Array
const b64 = await file.base64(); // base64 string

// File properties (no async needed)
file.exists; // boolean
file.size; // number (bytes)
file.uri; // file:// URI (read-only, changes on move/rename)
file.type; // MIME type string

// Download
const downloaded = await File.downloadFileAsync(url, new Directory(Paths.cache, 'downloads'));

// Directories
Paths.cache; // Directory — system-clearable cache
Paths.document; // Directory — persistent storage
Paths.bundle; // Directory — bundled assets (read-only)
```

## Keyboard Handling in Tab Navigators

**Never use `KeyboardStickyView`** inside a Bottom Tab navigator. It positions from the **window bottom** (absolute), but the tab content area doesn't reach the window bottom — the tab bar sits below it. When the keyboard opens and Android hides the tab bar, `KeyboardStickyView`'s translation overshoots by the tab bar height, creating a gap between the input and the keyboard.

**Use `KeyboardAvoidingView`** from `react-native-keyboard-controller` instead. It works within the flex layout by adding padding, not by absolute-positioning from the window bottom. Wrap the screen content (not just the input):

```tsx
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

// WRONG — KeyboardStickyView creates gap equal to tab bar height
<KeyboardStickyView offset={{ closed: 0, opened: 0 }}>
  <ComposerRoot>...</ComposerRoot>
</KeyboardStickyView>

// CORRECT — KeyboardAvoidingView wraps the screen content
<KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
  <ThreadRoot style={{ flex: 1 }}>
    <ThreadMessages ... />
    <ComposerRoot style={{ paddingBottom: insets.bottom }}>
      ...
    </ComposerRoot>
  </ThreadRoot>
</KeyboardAvoidingView>
```

The `paddingBottom: insets.bottom` on the composer handles safe area when the keyboard is closed. When the keyboard opens, `KeyboardAvoidingView` adds padding that pushes the composer above the keyboard.

## Navigation nach iOS 26 (Liquid Glass) und Android 17 (Material 3 Expressive)

Verbindlich für `apps/mobile`. Grundlage sind Apples HIG (Materials, Buttons, Sidebars, Toolbars, Sheets; Stand Dezember 2025) und Material 3 Expressive (App bars, Toolbars; developer.android.com „App bars“), Zitate in PR #6694. Alles gilt für beide Plattformen, wo nicht anders vermerkt.

**Kopfleiste (beide Plattformen)**

- **Zwei Kopfleisten, nach Seitenart, keine dritte:**
  - Tab-Seiten (Start, Projekte, Workplace, Termine) nehmen `TabScreen` in einem eigenen Stack (`TabStack` im `_layout.tsx` des Tabs). iOS bekommt damit die native Leiste: Menü-Knopf links, Titel mittig, rechts das Plus (`actions`) oder `headerRight`; auf Android wird `actions` der schwebende Plus-Knopf. Bei einer Aktion startet er sie direkt, bei zwei bis sechs klappt das Menü am Knopf auf (`FabMenu`, nach Materials FAB-Menü; Icon je Aktion in `glyph`), darüber kommt ein Blatt. Die Liste muss erstes Kind sein und `contentInsetAdjustmentBehavior="automatic"` tragen. Unter der Leiste nichts selbst anpinnen: Apples Rand endet an der Leiste. Mit `backdrop` (Start) läuft das Bild hinter die Leiste, der Inhalt beginnt darunter. Android behält `ScreenScaffold`.
  - **Suche über der Tab-Leiste (iOS 26; Projekte, Workplace, Termine):** `TabScreen` `search`, Text je Tab in `TAB_SEARCH`; `NativeTabs.BottomAccessory` in `NativeTabBar`, dazu `minimizeBehavior="onScrollDown"`; beim Scrollen rückt UIKit beide zusammen. iOS zeichnet den Inhalt zweimal (`usePlacement`), Zustand gehört deshalb in einen Store (`tabSearchStore`). Die Tastatur verdeckt die Leiste, getippt wird in einem eigenen Feld auf der Tastatur (`TabSearchField`). Vor iOS 26 bleibt die Suche der Kopfleiste.
  - Geschobene Seiten nehmen die **native Stack-Leiste**: das Layout setzt `screenOptions={useStackScreenOptions(…)}` (`components/navigation/stackHeader.tsx`), die Seite rendert `SubpageScreen` (Titel, `headerRight`, `pageColor`, `search`) oder setzt `<Stack.Screen options>`. iOS 26 liefert damit Glas, gruppierte Knöpfe und die Randgeste, Android den Material-Pfeil; nachbauen lässt sich das nicht dauerhaft.
  - **Scrollen unter der Leiste:** Was eine `SubpageScreen` zeigt, steht in `UnderHeader` (Liste oder ScrollView) bzw. `StaticUnderHeader` (Ladezustand, Fehler). Auf iOS 26 läuft die Seite unter der durchsichtigen Leiste weiter und bekommt so ihren Abstand, sonst liegt der Anfang darunter; auf Android tönt sich die Leiste, sobald etwas darunter liegt. Der Titel steht überall in Raleway (`HEADER_TITLE_STYLE`).
  - Bewusst ohne native Leiste: der Chat und das Notebook (randlose Seiten mit Verlauf und Composer, `ScreenScaffold` mit `onBack`), die Sites-Editoren (Glas-Leiste über der Vorschau, `SitesChrome`) und Formular-Sheets (`SheetHeader`).
  - **Falle:** die native Leiste kennt nur ihren eigenen Stapel. Die erste Seite eines verschachtelten Stacks (`(focused)`, Grüneratoren) bekam deshalb kein Zurück, sobald sie direkt aus einem Tab oder per Link geöffnet wurde. `useStackScreenOptions` setzt dort einen eigenen Knopf mit `goBackOr(fallback)`, auf Android auf jeder Seite (der native Pfeil kann keinen Grund haben).
- Links genau ein Navigations-Symbol: Menü auf Tab-Seiten, Zurück auf geschobenen Seiten (überall `BackButton`, in nativen Leisten `HeaderBackButton`: iOS Chevron, Android Pfeil im Kreis wie in den Einstellungen von Android 16, durchscheinend, damit er auf jeder Seite deren Farbe annimmt; keinen eigenen zeichnen), × auf Vollbild-Dialogen. Zurück heißt `goBackOr(Elternseite)`, nie ein blankes `router.back()`, das nach einem Link ins Leere führt. Symbole statt Text; nie „Zurück“ oder „Schließen“ als Beschriftung (HIG: „Use the standard Back and Close buttons“).
- Rechts nur die wichtigsten Aktionen als Symbole, Rest ins „…“-Menü. Apple: höchstens drei Gruppen; Text-Aktionen (z. B. „Bearbeiten“) von Symbolen getrennt halten.
- Titel kurz (HIG: unter 15 Zeichen, damit Platz für Bedienelemente bleibt), eine Zeile, gekürzt statt umbrochen.
- Seiten-Suche ist eine Aktion dieser Leiste (siehe **Suche**), kein Feld im Inhalt. Geschobene Seiten nehmen die native Suche (`SubpageScreen` `search`: `integratedButton`, nicht in die untere Werkzeugleiste, damit sie dort sitzt, wo die Tab-Seiten ihre Lupe haben).
- Das Profilmenü sitzt unten rechts im Menü (`ThreadListDrawer`) und öffnet nach oben, in keiner Kopfleiste. Rechts oben auf Start steht Groala für beide Friends (`FriendsButton`) und öffnet `/(focused)/friends`.
- Eine Webseite eine Ebene unter einer nativen Liste (ein Meeting, eine Terminumfrage) öffnet als `/(focused)/web-page`: schiebt sich herein, Zurück-Pfeil, Randgeste. Editoren, Formulare und Seiten mit Ungespeichertem bleiben im `/(fullscreen)/web-viewer` mit ×. Welche Pfade geschoben werden, sagt `isPushedPage` (`services/webview/hostChrome.ts`). Titel, „…“-Menü und Teilen einer solchen Seite stehen in der nativen Leiste, nicht noch einmal auf der Seite: `headerKind` gibt `'page'` zurück, die Seite meldet sie mit `useNativeEditorBar` und lässt ihren eigenen Kopf weg, sobald der Hook `true` liefert. Ihre Suche ist die native (`onSearch`, Nachrichten `PAGE_SEARCH`/`PAGE_SEARCH_END`).
- Mehrere Bereiche einer Tab-Seite (Projekte, Termine, Workplace): eine Seite mit Abschnitten, keine Umschalter. Oben „Zuletzt“ (fünf Einträge, gemischt; ein Symbol und die Art als Untertitel sagen, was es ist, mehr nicht), darunter je Bereich die ersten drei. Die Überschrift ist der Knopf zur Seite mit allen Einträgen und trägt dann einen Pfeil (`components/common/SectionHeading.tsx`), wie in Apples Fotos; ein leerer Bereich hat keinen Pfeil. Die Einträge sind Karten (`components/common/CardSection.tsx`). Die Suche geht über alle Bereiche. Keine zweite Tab-Leiste unten.
- **Tastatur in der WebView:** dort schrumpft `window.innerHeight` mit, und iOS schiebt die Seite hoch. Ein Sheet begrenzt seine Höhe deshalb mit `--mobile-keyboard-height`, nicht mit `--mobile-keyboard-offset` (`useMobileKeyboardOffset`).
- Android 17 kennt neben der kleinen Leiste die flexiblen mittleren/großen Kopfleisten (Untertitel, zentriert möglich) und Scroll-Verhalten (einklappen und wiederkommen / einklappen bis ganz oben). iOS hat dafür den großen Titel, der beim Scrollen in die Leiste wandert.

**Sheets und Dialoge**

- Ein Sheet ist für eine kurze, abgeschlossene Aufgabe; lange oder verzweigte Abläufe werden geschobene Seiten (HIG: „For complex or prolonged user flows, consider alternatives to sheets“).
- iOS: „Abbrechen“ (bzw. ×) links, „Fertig“ rechts als einzige Hauptaktion; „Fertig“ nur zusammen mit „Abbrechen“; nie alle drei (Abbrechen, Fertig, Zurück) zugleich. „Zurück“ schließt kein Sheet, sondern führt nur einen Schritt im Sheet zurück.
- Wegwischen nach unten muss gehen; bei ungespeicherten Änderungen erst nachfragen: `useDiscardGuard(dirty)` (`hooks/useDiscardGuard.ts`). react-native-screens hält dann das native Wegwischen an und meldet es als POP, ein `usePreventRemove` fängt Wischen, „Abbrechen“ und Android-Zurück. Nach dem Speichern `release()` rufen, bevor die Seite geht.
- Ein Sheet mit mehreren Höhen (Detents) bekommt einen Griff; auf dem iPhone die halbe Höhe anbieten, wenn der Inhalt schrittweise aufgeht.
- Android: Vollbild-Dialog mit × links und Hauptaktion rechts; unten die schmalere Werkzeugleiste (docked toolbar) statt der alten Bottom App Bar.

**Tab-Leiste**

- Beide Plattformen nehmen ihre eigene Leiste (`components/navigation/NativeTabBar.tsx`, `expo-router/native-tabs`): iOS Liquid Glass mit Beschriftung, Android Materials Navigation Bar nur mit Icons (wie ChatGPT und Claude; die Namen bleiben für Screenreader) in unserem Eukalyptus statt in den Farben des Hintergrundbilds. Vier feste Plätze: Start, Workplace, Projekte, Termine (nur mit Zugang). Kein Anheften, kein fünfter Platz, kein „Mehr“.
- **Android: die Leiste ist durchsichtig**, der Grund jeder Seite läuft darunter weiter, der Inhalt endet darüber (`TabScreen`, `SafeAreaView` aus `react-native-screens/experimental`, deshalb `disableAutomaticContentInsets`). Keine Farbe je Tab setzen: sie kommt einen Moment zu spät und blitzt beim Wechsel weiß auf. Abstände unten nur über `useTabBarClearance`.
- **Icons sind die vom Web**, als Template-PNG aus `assets/tab-icons/`. Die nativen Leisten zeichnen nur Bilder, keine SVG-Komponenten; SF Symbols sahen anders aus als Web. Neues oder geändertes Leisten-Icon: Geometrie in `scripts/build-tab-icons.ts` nachziehen und `pnpm --filter @gruenerator/mobile tab-icons` laufen lassen (macOS, rendert mit `sips`).
- iOS: Die Leiste bleibt beim Scrollen stehen (`minimizeBehavior="never"`), außer in Termine mit der Suche darüber (siehe oben).
- **Kein fünfter Platz für Suche**: ein Such-Tab (`role="search"`) nimmt der Leiste ein Fünftel der Breite. Die Suche sitzt im Menü.

**Scroll-Kette**

- react-native-screens findet die ScrollView eines Tabs nur über `subviews[0]` (`RNSScrollViewFinder`). Natives Nach-oben beim zweiten Tippen und der Abstand zur Leiste hängen daran.
- Deshalb steht die ScrollView in `TabScreen` vorn, und eine scrollende Tab-Seite nimmt `pageColor` statt `backdrop`. `ScreenScaffold` legt aus demselben Grund auf iOS den Inhalt vor die Kopfzeile (`column-reverse`). Eine View davor, auch eine leere Hintergrund-View, bricht die Kette. Falle in Fabric: eine View, die nur einen Hintergrund trägt, bekommt eine eigene native View, ihre Kinder landen aber im Elternteil.
- Prüfen mit lldb an der laufenden App (`RNSTabsScreenComponentView` → `subviews[0]` folgen), nicht am Screenshot.

**Suche**

- Übergreifende Suche (Chats, Dokumente, Designs, Notebooks, Medien; `/api/global-search`): Lupe unten im Menü (`ThreadListDrawer`, Muster der ChatGPT-App), öffnet `/(focused)/suche`.
- Suche innerhalb einer Seite (Android und geschobene Seiten, Tab-Seiten nur vor iOS 26; ab iOS 26 sitzt ihre Suche über der Tab-Leiste): eine Lupe oben rechts; ein Tipp macht die Kopfleiste selbst zum Suchfeld, fokussiert, mit „Abbrechen“ (`TabScreen` `search`; iOS nimmt das native Suchfeld). Nie ein Feld in der Liste und nie ein runder Such-Knopf über dem Inhalt — das ist weder iOS 26 noch Material 3.

**Liquid Glass**

- Nur in der Funktionsschicht: Leisten und Knöpfe, die über Inhalt schweben. **Nie im Inhalt** (Kacheln, Karten, Listenzeilen). Sparsam.
- Schwebende Knöpfe nehmen `GlassSurface` (`components/common/GlassSurface.tsx`): Glas ab iOS 26, Blur davor, Karte auf Android und bei „Transparenz reduzieren“.
- Höchstens ein eingefärbter (hervorgehobener) Knopf pro Ansicht, per `tintColor`; Kapselform.
- Das Menü (Drawer) selbst bleibt deckend: auf dem iPhone ist es ein einfahrendes Panel, keine Seitenleiste im Sinne der HIG. Glas tragen nur seine schwebenden Knöpfe unten, und die Liste läuft unter ihnen weiter. Eine feste Seitenleiste (iPad) dürfte Glas sein.

## Assistant UI ComposerInput (React Native)

**Never use `ComposerInput` from `@assistant-ui/react-native` directly.** It renders a fully controlled `<TextInput value={text} />` that reads every keystroke back from the store. On Android, the async JS→native round-trip causes the cursor to jump back one character when typing fast, making input feel laggy.

Instead, use an **uncontrolled `TextInput`** that writes to the store but never reads `value` back:

```tsx
import { useAui } from '@assistant-ui/react-native';

// WRONG — controlled, cursor jumps on fast typing
<ComposerInput multiline />;

// CORRECT — uncontrolled, syncs to store without reading back
const aui = useAui();
const inputRef = useRef<TextInput>(null);
<TextInput ref={inputRef} multiline onChangeText={(v) => aui.composer().setText(v)} />;
// Clear natively on send:
inputRef.current?.clear();
```

## OTA-Updates (`apps/mobile`)

`expo-updates` gegen **unseren eigenen xprem-Server** (expo-open-ota) unter
`https://ota.moritz-waechter.de`, **nicht** EAS Update — ab Version 1.5.5. Grund:
jede Update-Abfrage gegen `u.expo.dev` schickt die IP jedes Geräts an einen
US-Anbieter, die Datenschutzerklärung sagt „keine Drittlandübermittlung" (#3904).
Binaries bis 1.5.4 fragen weiter bei Expo; `eas update` erreicht nur noch sie.

Die ganze Update-Config steht in `app.config.js` und greift **nur**, wenn
`RELEASE_CHANNEL` gesetzt ist — gesetzt ist sie in den `eas.json`-Profilen
`preview` und `production`. Alle anderen Builds (`development`, `e2e-test`, jedes
lokale `expo run`) haben `updates.enabled: false`. Zwei Gründe, beide im Code
nachgesehen:

- EAS Build schreibt `expo-channel-name` nur, wenn `updates.url` auf `u.expo.dev`
  zeigt (`isEASUpdateConfigured` in `@expo/build-tools`). Für den eigenen Server
  setzt `app.config.js` den Header selbst; `channel` in `eas.json` wirkt dafür
  nicht mehr.
- Updates sind signiert (`certs/certificate.pem`, `keyid: main`). Ein Dev-Client
  mit eingebautem Zertifikat verlangt signierte Manifeste auch von Metro, und
  `expo start` bricht dann ohne privaten Schlüssel ab.

Der **private Schlüssel liegt nicht im Repo** (öffentlich!), sondern verschlüsselt
in der Postgres-Datenbank des xprem-Servers, versiegelt mit
`DB_KEYS_MASTER_KEY_B64`. Geht einer von beiden verloren, nehmen alle
ausgelieferten Binaries keine Updates mehr an, bis ein neuer Store-Build mit neuem
Zertifikat draußen ist. Das Zertifikat läuft am 30.09.2036 ab.

**Standardweg ist der Workflow** `apps/mobile/.eas/workflows/ota-update.yml`
(`eas workflow:run .eas/workflows/ota-update.yml`, Kanal und Nachricht als
Eingabe). Er zieht die EAS-Variablen der gewählten Umgebung, startet ohne
Metro-Cache und scheitert, wenn der GlitchTip-DSN nicht im Bundle steckt. Braucht
`EOO_TOKEN` als geheime EAS-Variable in `preview` und `production`. Von Hand:

```bash
cd apps/mobile
export EOO_TOKEN=…   # API-Token aus dem xprem-Dashboard
eas env:exec preview    'RELEASE_CHANNEL=preview    npx eoas@3.2.5 publish --branch preview'
eas env:exec production 'RELEASE_CHANNEL=production npx eoas@3.2.5 publish --branch production'
RELEASE_CHANNEL=production npx eoas rollback --branch production   # Notausgang
```

**`eas env:exec` ist Pflicht, nicht Komfort.** `eoas` startet `expo export` mit
`EXPO_NO_DOTENV=1` — die `.env` wird ignoriert, jede `EXPO_PUBLIC_*`-Variable muss
in der Shell stehen. Fehlt `EXPO_PUBLIC_SENTRY_DSN`, wird `if (!dsn) return;` fest
eingesetzt und der Minifier streicht die ganze Initialisierung: das Update schaltet
die Fehlerberichte still ab, ohne dass etwas scheitert. `eas env:exec <umgebung>`
speist dieselben EAS-Variablen ein, mit denen der Build gebaut wurde. **Zweite
Falle:** Metro cacht die Einsetzung. Wer einmal ohne Variable exportiert hat,
bekommt sie auch mit Variable nicht, bis der Cache leer ist
(`npx expo export --clear` einmal laufen lassen) — `eoas` meldet dann
„No changes found". Gegenprobe nach jedem Publish:
`strings dist/_expo/static/js/android/*.hbc | grep -c glitchtip` muss 1 sein.

`RELEASE_CHANNEL` wählt die Config, mit der das Bundle exportiert wird, `--branch`
das Ziel; beide gleich halten. Ohne `RELEASE_CHANNEL` fehlt `updates.url` in der
Config, und `eoas` weiß nicht, wohin. `eoas publish` legt Hermes-Source-Maps
neben das Bundle (`dist/`) — die gehören danach zu GlitchTip, sonst bleiben
Stack-Traces aus OTA-Bundles minifiziert. `EOO_TOKEN` ist ein API-Token aus dem
xprem-Dashboard (Postgres-Modus); im zustandslosen Modus stattdessen `EXPO_TOKEN`
und kein `EOO_TOKEN` setzen. Server-Seite: `services/ota/README.md`.

> **Nur von `master` veröffentlichen — und erst, wenn das Backend-Deploy durch
> ist.** Mobile spricht mit dem deployten Prod-Backend. Das ist dieselbe Falle
> wie bei Desktop (siehe `CLAUDE.md`), nur schärfer: einen Desktop-Build muss
> sich jemand aktiv holen, ein OTA-Push landet ungefragt auf jedem Gerät. JS,
> das einen Endpunkt aufruft, den Prod noch nicht kennt, hängt in
> Ladeskeletten. Für Riskantes: prozentualer Rollout statt Vollausrollung
> (`eoas publish --rollout-percentage`, nur im Postgres-Modus von xprem).

**OTA oder Store-Build — die Regel.** Ein Update tauscht nur das JS-Bundle und
die Assets, die der Code per `require` lädt. Alles, was beim Prebuild in
`android/`/`ios/` landet, kommt nur mit einem Store-Build. Maßstab ist die
Quellenliste von `@expo/fingerprint` (`npx @expo/fingerprint .`, am 30.09.2026
für dieses Projekt ausgelesen):

| Änderung                                                                                                                                                                                            | Weg                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `app.json`/`app.config.js`: Plugins, Permissions, Scheme, Bundle-ID, `updates.*` (URL, Kanal-Header, Zertifikat), `runtimeVersion`                                                                  | Store-Build + `version`                                                                         |
| `plugins/*.js`, `config/with*.ts` (eigene Config-Plugins)                                                                                                                                           | Store-Build + `version`                                                                         |
| Icon, Adaptive Icon, Splash, die Schriften aus dem `expo-font`-Plugin                                                                                                                               | Store-Build + `version`                                                                         |
| Paket mit nativem Code neu, entfernt oder in **irgendeiner** Version gehoben — auch per Lockfile, Dependabot oder Override. Erkennbar an `android/`, `ios/` oder `expo-module.config.json` im Paket | Store-Build + `version`                                                                         |
| Expo-SDK-, React-Native-Upgrade, `expo-build-properties`                                                                                                                                            | Store-Build + `version`                                                                         |
| JS/TS in `apps/mobile` und `packages/*`, Texte, Styles, reine JS-Pakete, per `require` geladene Bilder                                                                                              | OTA                                                                                             |
| `EXPO_PUBLIC_*` in der EAS-Umgebung (der Wert wird ins Bundle eingesetzt), z. B. ein neuer DSN                                                                                                      | OTA                                                                                             |
| `eas.json`, `.easignore`, `.gitignore`, `scripts` in `package.json`                                                                                                                                 | weder noch — der Fingerprint zählt sie, das Binary ändert sich nicht; wirkt beim nächsten Build |

Was der Fingerprint **nicht** sieht und trotzdem bricht: JS, das eine native
Methode aufruft, die das ausgelieferte Binary nicht hat — etwa nach einem
Paket-Update, bei dem nur die JS-Seite ins Update käme. Deshalb die Zeile oben:
ein natives Paket zu heben ist **immer** ein Store-Build, auch als Patch-Version.
Und JS, das einen neuen Backend-Endpunkt braucht, geht erst nach dem
Backend-Deploy raus (siehe oben). Reihenfolge bei jedem Update: `preview`, auf
einem Preview-Build derselben `version` prüfen, dann `production`.

**Automatisch prüfen lässt sich die Regel hier nicht.** Der naheliegende Wächter —
Fingerprint des ausgelieferten Builds gegen den aktuellen Stand — scheitert an der
Reproduzierbarkeit: den von EAS gespeicherten Fingerprint von Build `504a80d2`
(`1bb18afa…`, 1.5.5, preview) ergibt lokal keine von vier Rechnungen
(Projekt- und neueste `@expo/fingerprint`-Version, nur Android, mit der
Build-Umgebung aus `eas.json`; 30.09.2026). Die Tabelle ist die Prüfung.

**`runtimeVersion` ist `{ "policy": "appVersion" }`** — und das ist eine
Notlösung mit einer Pflicht daran, keine freie Wahl.

`fingerprint` wäre das bessere Verfahren und stand hier auch: die App hat vier
handgeschriebene Config-Plugins, eine Änderung daran verändert den nativen
Output, ohne `version` anzufassen. Nur lässt sich der Fingerprint in diesem
Repo nicht verifizieren. EAS berechnet ihn zweimal — auf der Maschine, die
`eas build` startet, und noch einmal auf dem Worker — und bricht bei
Abweichung ab (`Runtime version calculated on local machine not equal to
runtime version calculated during build`). Der Vergleich setzt voraus, dass
beide Seiten denselben `node_modules`-Baum haben; der EAS-Upload lässt
`node_modules` und die meisten Workspace-Mitglieder bewusst weg (siehe
`.easignore`), der Worker installiert selbst. Gemessen an drei Builds
(2026-07-27) unterschied sich genau eine Quelle:
`node_modules/@react-native-masked-view/masked-view`, Grund
`rncoreAutolinkingAndroid` — lokal `8cdd4a86`, auf EAS `b7bc27de`. Weder das
lokale `android/`-Prebuild-Verzeichnis noch verschachtelte `node_modules`
erklären es (beide stehen in den Default-Ignore-Paths, nachgerechnet). Wer den
Fingerprint zurückholen will, fängt bei dieser einen Zeile an — die
Fehlermeldung enthält seit eas-cli 21 den vollständigen Quellen-Diff im
Build-Log unter `CONFIGURE_EXPO_UPDATES`.

**Die Pflicht:** Unter `appVersion` verteilt der Server jedes Update an jedes
Binary derselben `version`. Jede native Änderung — Config-Plugin, Permission,
neues Native-Modul, SDK-Upgrade — braucht deshalb **zwingend** eine Erhöhung
von `expo.version` in `app.json` im selben PR. `autoIncrement` erhöht nur
`versionCode`/`buildNumber`, nicht `version`; das genügt nicht. Wird das
vergessen, lädt ein altes Binary JS nach, das ein Modul erwartet, das es nicht
hat — und stürzt beim ersten Aufruf ab.

`eoas publish` bündelt **lokal** mit Metro, nicht in der Cloud: der Zustand von
`pnpm install` auf der Maschine ist der, der ausgeliefert wird. Nach jedem
Dependency-Merge vorher root-`pnpm install`.

Am Gerät sichtbar wird der Stand unter **Einstellungen → App-Version**: bei
einem eingebetteten Start nur die Store-Version, bei einem laufenden Update
zusätzlich das Bundle-Datum. Tippen prüft manuell. `Updates.isEnabled` ist in
Dev-Builds `false`, dort ist die Zeile nicht antippbar.

## Docs Expo (Android APK)

The `apps/docs-expo` Expo 55 app is built locally as a debug APK.

- **Android package**: `de.gruenerator.docs`

```bash
# 1. Check project health
cd apps/docs-expo && npx expo-doctor

# 2. (Re)generate native project (always run after dependency changes)
cd apps/docs-expo && npx expo prebuild --platform android --clean

# 3. Build the debug APK (single-arch for speed — device is arm64-v8a)
cd apps/docs-expo/android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a

# 4. APK output location:
#    apps/docs-expo/android/app/build/outputs/apk/debug/app-debug.apk
# Copy to Windows Downloads (WSL):
cp apps/docs-expo/android/app/build/outputs/apk/debug/app-debug.apk /mnt/c/Users/morit/Downloads/gruenerator-docs-debug.apk

# 5. Install on connected device via USB (WSL → Windows ADB)
ADB=/mnt/c/Users/morit/AppData/Local/Android/Sdk/platform-tools/adb.exe
$ADB install -r 'C:\Users\morit\Downloads\gruenerator-docs-debug.apk'

# 6. Set up Metro dev server for on-device debugging (always use port 8082, mirror to 8081)
$ADB reverse tcp:8082 tcp:8082
$ADB reverse tcp:8081 tcp:8082
cd apps/docs-expo && npx expo start --port 8082 --localhost
```

**Notes:**

- Use `npx expo-doctor` (not `expo doctor`) — the local CLI doesn't support it.
- `npx expo install --check` validates dependency versions against the installed SDK.
- Metro config overrides (`unstable_enableSymlinks`, `watchFolders`) are required for pnpm monorepo support — expo-doctor warnings about these are expected.
- The `android/` directory is regenerated by prebuild and should not be committed (add to `.gitignore` if needed).
- TypeScript check: `npx tsc --noEmit --project apps/docs-expo/tsconfig.json`
- **URI scheme**: The docs app uses `gruenerator-docs://` (distinct from `apps/mobile` which uses `gruenerator://`). Both `app.json` scheme and `auth.ts` `makeRedirectUri` must match.
- **ADB in WSL**: USB devices aren't accessible from WSL — use Windows `adb.exe` with Windows-style paths (`C:\...`), not `/mnt/c/...`.
- **ADB reverse ports are ephemeral**: They reset after app uninstall/reinstall or ADB daemon restarts. Always re-run `adb reverse` after reinstalling.
- **Signature conflicts on reinstall**: `expo prebuild --clean` regenerates the debug keystore. Must `adb uninstall` before `adb install` (no `-r`) to avoid signature mismatch.
- **Text documents open in `web-viewer`** (`/office/:id`, like sheets, slides, boards, canvas) since 10/2026 — the BlockNote `'use dom'` editor and its native shell are gone. The `isomorphic-webcrypto` shim in `metro.config.js` only mattered for Yjs/lib0 inside that DOM bundle; it is inert now. Without it a Yjs-carrying DOM bundle fails silently with blank pages.
- **Fast debug builds**: Pass `-PreactNativeArchitectures=arm64-v8a` to `./gradlew assembleDebug` to build only for the target device arch. The default builds all 4 archs (armeabi-v7a, arm64-v8a, x86, x86_64) which is ~4x slower.
- **Avoid unnecessary `prebuild --clean`**: Only needed when native dependencies change. Incremental `./gradlew assembleDebug` reuses Gradle caches and is much faster.
- **Always use port 8082 for Metro in WSL**: Port 8081 is permanently occupied by ADB reverse tunnels. Always start Metro on 8082 and mirror both ports: `adb reverse tcp:8082 tcp:8082 && adb reverse tcp:8081 tcp:8082` (device app defaults to 8081, this redirects it to 8082).
- **Expo dev client doesn't auto-connect**: After installing a fresh debug APK, the Expo dev client shows its launcher instead of loading the app. Deep-link it to Metro: `$ADB shell am start -a android.intent.action.VIEW -d "exp+gruenerator://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" de.gruenerator.app`
- **DOM component debugging** (today only `MathViewDOM`): `console.log` inside `'use dom'` components goes to the WebView console (Chrome DevTools → Remote Devices), NOT Metro terminal. Render debug state on-screen instead.
- **Hot reload works for JS/TS changes**: When Metro is running, editing TypeScript/JSX files triggers hot reload on the device — no need to rebuild the APK. Only rebuild (`./gradlew assembleDebug`) when native dependencies change. A full APK rebuild for pure JS changes wastes time.
- **Metro cache stale after `--clear` restart**: When restarting Metro with `--clear`, the first bundle takes longer but is fresh. A `Bundled Xms (1 module)` line after changes usually means the cache is stale — restart Metro if this happens.
- **Docs Expo domains**: API is at `docs.gruenerator.eu/api`, Hocuspocus at `docs.gruenerator.eu/hocuspocus` (NOT `gruenerator.eu`).
