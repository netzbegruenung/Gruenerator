/**
 * Barrierefreiheits-Audit-Lane (WCAG 2.2 AA im Rahmen von EN 301 549).
 *
 * Warum diese Lane zusätzlich zu den axe-Prüfungen im `dom`-vitest-Projekt
 * existiert: jsdom hat kein Layout und kein Canvas. `color-contrast`,
 * `target-size` und alles, was berechnete Styles braucht, ist dort
 * grundsätzlich nicht prüfbar und in `src/test-utils.tsx` bewusst abgeschaltet.
 * Erst ein echter Browser liefert diese Ergebnisse — deshalb hier.
 *
 * Die Lane prüft ROUTEN, nicht Komponenten. Komponenten-Regressionen gehören
 * weiter in die `.vitest.tsx`-Tests neben der Komponente.
 *
 * Routen UND Überlagerungen werden in BEIDEN Farbmodi geprüft (siehe
 * `THEMES`). Das ist die einzige Stelle im Haus, an der der Dunkelmodus
 * überhaupt messbar ist — die Begründung steht dort.
 *
 * Einzige Voraussetzung (sonst skippt die Suite):
 *   VITE_E2E_AUTH_BYPASS=true   im Env des Dev-Servers
 *
 * Ohne Bypass würde jede Route auf die Loginseite umleiten und wir würden
 * 13× dieselbe Seite prüfen — ein grüner Lauf ohne Aussage. Ein Backend
 * braucht die Lane nicht: die Datenpfade beantwortet `apiFixtures.ts`.
 *
 * Abarbeitungsplan und Zielstandard: docs/barrierefreiheit-audit-plan.md
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import AxeBuilder from '@axe-core/playwright';
import { type SettingsTab } from '@gruenerator/shared/settings';
import { test, expect, type Page, type Request } from '@playwright/test';
import { type Spec } from 'axe-core';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';

import { AUSGENOMMEN, GEMESSEN, musterRegex } from './a11yRoutes.js';
import {
  FIXTURE_BOARD_ID,
  KARTEN,
  OFFICE_EDITOREN,
  PDF_FIXTURE_ID,
  PROFIL_BENUTZERNAME,
  boardState,
  installApiFixtures,
  pdfEdits,
} from './fixtures/apiFixtures.js';

/**
 * Der Bypass, an dem diese Lane hängt, ist **rein clientseitig**:
 * `useAuth.ts` liefert bei `VITE_E2E_AUTH_BYPASS=true` auf einem
 * localhost-Host eine synthetische Sitzung, ohne das Backend zu fragen
 * (`buildE2EBypassAuthData`). Die Lane braucht also kein laufendes Backend
 * und kein Token — sie braucht nur einen Dev-Server, der mit dem Flag
 * gestartet wurde.
 *
 * Das war bis 08/2026 anders verdrahtet: geprüft wurde, ob das *Backend* auf
 * `localhost:3001` den Header `x-dev-auth-bypass` honoriert. In CI lief dort
 * nie etwas, also skippte die Suite dort **immer** — 22 von 22 Prüfungen,
 * auf jedem PR, unter einem grünen Haken namens „axe-core (WCAG 2.2 AA)".
 */
const BYPASS_AKTIV = process.env.VITE_E2E_AUTH_BYPASS === 'true';

/**
 * Der Tag-Satz, gegen den geprüft wird. `wcag22aa` ist der eigentliche
 * Zielstandard; die älteren Tags sind kumulativ enthalten und müssen trotzdem
 * genannt werden, weil axe-core sie nicht implizit einschließt.
 *
 * `best-practice` ist bewusst NICHT dabei: das sind Deque-Empfehlungen ohne
 * Normbezug. Sie in dieselbe Liste zu werfen, macht den Unterschied zwischen
 * „verstößt gegen WCAG" und „könnte schöner sein" unsichtbar.
 */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * axe nimmt einen nicht-leeren `placeholder` als Namen eines Formularfelds hin
 * (Prüfung `non-empty-placeholder`, nur von der Regel `label` benutzt). Für
 * WCAG 2.2 SC 3.3.2/4.1.2 reicht das nicht: der Hinweis verschwindet beim
 * Tippen und ist mobil oft zu knapp („Schreibe..." im Chat, #5530). Gespiegelt
 * in den `test-utils` der jsdom-Lanes.
 *
 * `AxeBuilder` hat kein `configure()`; der Aufruf hängt deshalb hinter der
 * axe-Quelle, die der Builder in jede Seite und jeden Frame injiziert.
 */
const PLATZHALTER_IST_KEIN_NAME: Spec = {
  checks: [{ id: 'non-empty-placeholder', enabled: false }],
};
const AXE_SOURCE = `${readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')}
;axe.configure(${JSON.stringify(PLATZHALTER_IST_KEIN_NAME)});`;

/**
 * Waits until no finite animation or CSS transition is running (endless ones,
 * such as spinners, are ignored), and stays quiet for two polls in a row.
 * `color-contrast` otherwise samples an in-between frame: a button that was
 * just enabled still fades up from `disabled:opacity-50` and measures #808080
 * on white (#6369). A fixed wait does not cover a transition that starts late.
 * 10 s, not 5: the logged-out start page (`/`) mounts its 2.4 s sunrise entrance
 * late on a busy machine, and 5 s timed out there while it was still running.
 */
async function animationenAbwarten(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window as Window & { __ruhigeMessungen?: number };
      const laeuft = document
        .getAnimations()
        .some(
          (a) =>
            a.playState === 'running' &&
            Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity)
        );
      w.__ruhigeMessungen = laeuft ? 0 : (w.__ruhigeMessungen ?? 0) + 1;
      return w.__ruhigeMessungen >= 2;
    },
    undefined,
    { polling: 100, timeout: 10_000 }
  );
}

const HOECHSTENS_MS = 1500;
const RUHE_MS = 500;

/**
 * Wartet, bis die Seite `RUHE_MS` lang weder ihr DOM geändert noch gerechnet
 * noch eine Anfrage offen hat — höchstens `hoechstens` Millisekunden. Eine Seite, die nie ruhig
 * wird (gehaltene Anfrage, endlos per Skript bewegtes Element), wartet also so
 * lange wie die feste Frist, die hier vorher stand. Die kostete auf jeder der
 * ~500 Seiten 1,5 s, auch wenn die Seite längst stand.
 *
 * `ruheBeobachten()` muss vor dem Laden gelaufen sein.
 */
const offeneAnfragen = new WeakMap<Page, { offen: Set<Request>; zuletzt: number }>();

async function ruheBeobachten(page: Page): Promise<void> {
  if (offeneAnfragen.has(page)) return;
  const stand = { offen: new Set<Request>(), zuletzt: Date.now() };
  offeneAnfragen.set(page, stand);
  const fertig = (anfrage: Request) => {
    stand.offen.delete(anfrage);
    stand.zuletzt = Date.now();
  };
  page.on('request', (anfrage) => stand.offen.add(anfrage));
  page.on('requestfinished', fertig);
  page.on('requestfailed', fertig);
  await page.addInitScript(() => {
    const w = window as Window & { __letzteAenderung?: number };
    w.__letzteAenderung = performance.now();
    new MutationObserver(() => {
      w.__letzteAenderung = performance.now();
    }).observe(document, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
    // Rechnet die Seite noch (ein Chunk wird ausgeführt, React rendert), steht
    // das DOM still, ohne fertig zu sein. Dann kommt dieser Takt verspätet.
    let takt = performance.now();
    setInterval(() => {
      const jetzt = performance.now();
      if (jetzt - takt > 100) w.__letzteAenderung = jetzt;
      takt = jetzt;
    }, 25);
  });
}

async function ruheAbwarten(page: Page, hoechstens = HOECHSTENS_MS): Promise<void> {
  const stand = offeneAnfragen.get(page);
  if (!stand) throw new Error('ruheBeobachten() lief nicht vor dem Laden der Seite.');
  // Was vor dem Aufruf still war, zählt nicht: ein Tastendruck unmittelbar davor
  // hat das DOM vielleicht noch gar nicht erreicht.
  const beginn = Date.now();
  while (Date.now() - beginn < hoechstens) {
    await page.waitForTimeout(50);
    if (Date.now() - beginn < RUHE_MS) continue;
    if (stand.offen.size > 0 || Date.now() - stand.zuletzt < RUHE_MS) continue;
    const still = await page
      .evaluate(() => {
        const w = window as Window & { __letzteAenderung?: number };
        return performance.now() - (w.__letzteAenderung ?? performance.now());
      })
      // Navigiert die Seite gerade, ist sie nicht ruhig.
      .catch(() => 0);
    if (still >= RUHE_MS) return;
  }
}

function wcagAxe(page: Page): AxeBuilder {
  return new AxeBuilder({ page, axeSource: AXE_SOURCE }).withTags(WCAG_TAGS);
}

/**
 * Struktur, Umbruch und Zoom laufen seit 12/2026 über dieselben Routen wie die
 * WCAG-Prüfung: jede aus `GEMESSEN` (`a11yRoutes.ts`), und welche Route warum
 * fehlt, steht dort in `AUSGENOMMEN`. Bis dahin waren es nur die 29 Kernseiten —
 * der Rest der Lane hatte keinen Umbruch-Beleg (WCAG 1.4.10/1.4.12/1.4.4).
 *
 * **Jede Route muss die Seite sein, die sie behauptet.** Von den ersten
 * zwanzig Einträgen waren SIEBEN Weiterleitungen — die Lane maß in Wahrheit
 * dreizehn verschiedene Seiten, den Chat-Einstieg davon viermal (`/`,
 * `/settings`, `/profile` → Startfläche; `/notebooks`, `/agents`,
 * `/image-studio`, `/boards` → andere gemessene Seiten; `/documents` → 404).
 * Dagegen steht der Weiterleitungs-Riegel in `gotoAuthenticated()`, und
 * Weiterleitungen prüft der Block `Barrierefreiheit: Weiterleitungen` getrennt.
 */
const ROUTES = GEMESSEN;

/** Adressen, für die der Bypass-Nutzer Instanz-Admin ist (adminToolsGate, RequireAdmin, sitesGate). */
const ADMIN_ADRESSEN = new Set(GEMESSEN.filter((r) => r.admin).map((r) => r.url));

/**
 * Adressen, die nur ohne Sitzung zu sehen sind. Sie werden unter
 * `gast.localhost` geladen: Chromium löst jede `*.localhost`-Adresse auf die
 * eigene Maschine auf, `vite preview` lässt sie zu, und der Bypass greift dort
 * NICHT (`isE2EBypassAllowedHost` kennt nur `localhost`). Die Sitzungsabfrage
 * beantwortet die Auffangregel in apiFixtures ohne Nutzer — das ist „abgemeldet".
 */
const GAST_ADRESSEN = new Set(GEMESSEN.filter((r) => r.ausgeloggt).map((r) => r.url));

function gastUrl(route: string): string {
  const basis = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:3000');
  basis.hostname = 'gast.localhost';
  return new URL(route, basis).toString();
}

/**
 * Beide Farbmodi. Der Grund, warum das hier steht und nicht in den
 * Komponententests: Dunkelmodus ist im Wesentlichen eine Aussage über
 * *berechnete Farben*, und die sind nur im echten Browser messbar — in jsdom
 * ist `color-contrast` abgeschaltet (siehe `src/test-utils.tsx`), ein
 * Dunkelmodus-Lauf dort würde also exakt dieselben Regeln prüfen wie der helle
 * und nur die Laufzeit verdoppeln. Auch die Struktur-Lane
 * (`a11y-structure.spec.ts`) bleibt bewusst einfarbig: ein ARIA-Baum kennt
 * keine Farbe.
 *
 * Der Modus wird auf zwei Wegen gestellt, weil die App ihn auf zwei Wegen
 * lesen kann (`index.html`, Vorbemalungs-Skript): die Playwright-Emulation
 * `colorScheme` beantwortet `prefers-color-scheme` für die Vorgabe `system`,
 * der gesetzte `themePreference`-Schlüssel deckt die ausdrückliche Wahl ab.
 * Beide auf denselben Wert — widersprächen sie sich, wüsste man hinterher
 * nicht, welcher Pfad gemessen wurde.
 */
const THEMES = ['light', 'dark'] as const;
type Theme = (typeof THEMES)[number];

const modusName = (theme: Theme): string => (theme === 'dark' ? 'dunkel' : 'hell');

/**
 * Bekannte Altlast. Jeder Eintrag ist ein Befund aus dem Baseline-Lauf, der
 * noch nicht behoben ist — NICHT eine Regel, die uns egal wäre.
 *
 * Warum als Ausnahmeliste und nicht als roter Build: eine Lane, die am ersten
 * Tag rot ist, wird abgeschaltet statt abgearbeitet. Die Liste ist der
 * Arbeitsvorrat von Welle 3; sie darf nur schrumpfen. Wer einen Eintrag
 * hinzufügt, begründet ihn im PR.
 *
 * Leer = Ziel erreicht.
 *
 * Stand 08/2026, gemessen mit festem Datenstand über die bereinigte
 * Routenliste. `color-contrast` stand vorher auf ALLEN zwanzig Routen — das
 * war der Marken-Grün-Befund, und der ist mit #2334 (Eukalyptus) und der
 * Grau-Rampe erledigt. Zwölf Routen sind jetzt ohne jede Ausnahme.
 */
const KNOWN_VIOLATIONS: Record<string, string[]> = {
  // `/boards/:id` ist ohne Eintrag (`button-name` an den Spaltenmenüs und
  // `color-contrast` an der Schnellleiste sind behoben). Die Routen-Prüfung
  // sieht nur ein LEERES Board: die Karten leben in einem Yjs-Dokument, das
  // über Hocuspocus per WebSocket synchronisiert wird (`useBoardState`), und
  // ohne diesen Server bleibt `isSynced` false. Die Karten (`nested-interactive`
  // u. a.) misst `Barrierefreiheit: Board mit Karten` weiter unten, mit einem
  // Hocuspocus-Ersatz über `page.routeWebSocket()`. Die Komponententests
  // (`kanban.vitest.tsx`, `list.vitest.tsx`) bleiben die Gegenprobe.
  //
  // Auch die Office-Editoren (`Barrierefreiheit: Office-Editoren`) stehen ohne
  // Eintrag: Univers Rollen und Namen repariert `univerA11y.ts`, die
  // Zielgrößen `SheetsEditor.css` (#6270).
};

/**
 * Zusätzliche Altlast, die NUR im Dunkelmodus auftritt. Getrennt von der Liste
 * oben, weil die Trennung die eigentliche Information ist: ein Eintrag hier
 * heißt „dieselbe Stelle ist hell in Ordnung und dunkel nicht" — also ein
 * Token, das nur eine der beiden Rollen bedient, und kein allgemeiner Mangel.
 *
 * Leer = der Dunkelmodus trägt so weit wie der helle. Der Baseline-Lauf vom
 * 13.08.2026 fand über die damaligen Routen keinen Dunkelmodus-Verstoß; die
 * vier Einträge aus der Messung jeder Route (12/2026) behob #6426 am Token.
 */
const KNOWN_VIOLATIONS_DARK: Record<string, string[]> = {};

function bekannteAusnahmen(theme: Theme, route: string): string[] {
  const basis = KNOWN_VIOLATIONS[route] ?? [];
  if (theme !== 'dark') return basis;
  return [...new Set([...basis, ...(KNOWN_VIOLATIONS_DARK[route] ?? [])])];
}

async function gotoAuthenticated(page: Page, theme: Theme, route: string): Promise<void> {
  await page.addInitScript((gewuenscht) => {
    localStorage.setItem(
      'themePreference',
      JSON.stringify({ value: gewuenscht, timestamp: Date.now() })
    );
  }, theme);
  if (ADMIN_ADRESSEN.has(route)) {
    await page.addInitScript(() => sessionStorage.setItem('gr.devBypassAdmin', 'true'));
  }
  await installApiFixtures(page);
  await ruheBeobachten(page);
  const gast = GAST_ADRESSEN.has(route);
  await page.goto(gast ? gastUrl(route) : route, { waitUntil: 'domcontentloaded' });
  // Auf Ruhe warten statt auf `networkidle`: die App hält SSE-Verbindungen
  // offen, `networkidle` würde in den Timeout laufen.
  //
  // Vorher aber auf die STYLES warten, nicht nur auf den Inhalt.
  // `color-contrast` misst berechnete Farben — solange das Stylesheet nicht
  // angewandt ist, misst axe die Browser-Vorgaben und meldet Funde, die es im
  // Produkt nicht gibt. Erkennungszeichen: bei gleichem Stand fallen in jedem
  // Lauf ANDERE Routen durch, und einzeln ist keine davon reproduzierbar.
  // `load` wartet auf die verlinkten Stylesheets, `document.fonts.ready` auf
  // die Schriften — beides verschiebt Layout und Farben.
  //
  // `load` allein genügt hier aber NICHT, und das ist der Kern: der
  // Vite-Dev-Server liefert CSS als JS-Modul aus und hängt es erst beim
  // Auswerten als `<style>` ein. `load` ist da längst gefeuert.
  await page.waitForLoadState('load');
  // Einmal nachfassen: `/apps` und `/suche` navigieren nach dem ersten Rendern
  // noch clientseitig, und wer dabei in `page.evaluate` steht, stirbt mit
  // „Execution context was destroyed". Das ist ein Wackler des Prüfmittels und
  // kein Befund — er trifft hell wie dunkel und in jedem Lauf andere Routen.
  // Bisher fiel er nicht auf, weil CI zweimal wiederholt; sichtbar wurde er
  // erst, als die Lane mit beiden Farbmodi doppelt so viele Seiten lud.
  for (const versuch of [1, 2]) {
    try {
      await page.evaluate(() => document.fonts.ready);
      break;
    } catch (fehler) {
      if (versuch === 2) throw fehler;
      await page.waitForLoadState('load');
    }
  }
  // Das Bereitschaftssignal statt einer Uhr: `--background-color` steht in
  // `assets/styles/common/variables.css`. Ist es berechenbar, liegt unsere
  // Farbebene an. Eine feste Frist kann das nicht leisten — sie ist auf einem
  // ausgelasteten CI-Runner mal lang genug und mal nicht, und der Unterschied
  // sieht aus wie ein Kontrastbefund.
  await page.waitForFunction(
    () =>
      getComputedStyle(document.documentElement).getPropertyValue('--background-color').trim() !==
      '',
    undefined,
    { timeout: 15_000 }
  );

  // Und dann auf die SEITE warten, nicht nur auf ihre Farben. Im CI-Lauf vom
  // 13.08.2026 hieß die gemeldete Stelle `:root` — das ist keine Oberfläche,
  // das ist der Ladezustand: `AuthSplash` liegt als `fixed inset-0` über allem,
  // solange `/auth/status` nicht geantwortet hat, und axe misst dann brav den
  // Platzhalter.
  //
  // Als **positive** Bedingung formuliert, und das ist der Punkt: ein erster
  // Versuch wartete mit `waitFor({ state: 'detached' })` auf das Verschwinden
  // des Splashs — und der Zustand ist erfüllt, solange das Element noch gar
  // nicht da ist. Auf einem langsamen Runner lief die Prüfung damit VOR dem
  // Ladezustand durch und maß ihn anschließend mit. Der Lauf wurde dadurch
  // schlechter, nicht besser (11 Wiederholungen statt 2).
  //
  // `AuthSplash` rendert kein `<main>` — die Bedingung unten kann er also
  // nicht erfüllen, egal wie die Zeiten fallen. `PageLayout` setzt genau ein
  // `<main id="main-content">` auf jeder Route.
  await page.waitForFunction(
    () => {
      if (document.querySelector('[aria-label="Wird geladen"]')) return false;
      const inhalt = document.querySelector('main');
      return !!inhalt?.querySelector('h1, h2, button, a, input');
    },
    undefined,
    { timeout: 20_000 }
  );
  await ruheAbwarten(page);

  // Der Riegel für den Farbmodus, und er gehört zur selben Fehlerklasse wie die
  // vier darunter: greift die Umschaltung nicht, misst der dunkle Lauf zweimal
  // dieselbe helle Seite — doppelte Laufzeit, verdoppelte Zusage, kein
  // zusätzliches Wissen. Und weil hell heute grün ist, wäre er grün.
  //
  // Mit Gegenprobe: setzt man BEIDE Hebel oben auf `light` und lässt den
  // dunklen Durchlauf trotzdem laufen, fallen alle 13 Prüfungen hier durch.
  // Nur einen zu neutralisieren genügt nicht — der gesetzte
  // `themePreference`-Schlüssel überstimmt `prefers-color-scheme`, weil eine
  // ausdrückliche Wahl die Systemvorgabe schlägt. Genau deshalb stehen beide.
  const gemessen = await page.evaluate(() => document.documentElement.dataset.theme);
  expect(
    gemessen,
    `${route} steht auf data-theme="${gemessen}", geprüft werden sollte "${theme}".`
  ).toBe(theme);

  // Drei Riegel gegen dieselbe Fehlerklasse: eine Messung, die etwas anderes
  // prüft als die genannte Route, meldet ein Ergebnis, das erfreulich aussieht
  // und nichts aussagt. Ohne Bypass ist das 19× die Loginseite, bei einer
  // falsch geschriebenen Route 1× die Nicht-gefunden-Seite, und bei einer
  // Weiterleitung eine zweite Messung derselben Seite unter fremdem Namen.
  // Alle drei muss die Lane als Fehler melden, nicht als Befund.
  const landed = new URL(page.url()).pathname;
  expect(
    landed.startsWith('/login') && route !== '/login' && !gast,
    `${route} ist auf ${landed} umgeleitet — der Dev-Auth-Bypass greift nicht.`
  ).toBe(false);
  // Und umgekehrt: eine Gast-Seite, auf der doch eine Sitzung steht, leitet auf
  // die Startfläche weiter und fällt dort am Riegel darunter auf.
  // Der Riegel, der `/boards` entlarvt hat: die Route war ein
  // `createRedirect('/office')`, also maß die Lane `/office` zweimal.
  expect(
    landed,
    `${route} leitet auf ${landed} weiter und misst dort eine Seite,
die unter ihrem eigenen Namen ohnehin geprüft wird.`
  ).toBe(route);
  expect(
    await page.locator('.not-found-container').count(),
    `${route} rendert die Nicht-gefunden-Seite — die Route gibt es nicht.`
  ).toBe(0);

  // Der vierte Riegel derselben Klasse, und der teuerste bisher: `/studio`,
  // `/media-library` und `/projekte` zeigten die Fehlergrenze statt der Seite,
  // und axe fand darauf brav null Verstöße. Drei von dreizehn Routen meldeten
  // also „sauber" über eine Seite, die niemand je zu sehen bekommt.
  // Die Ursachen lagen alle in apiFixtures, aber das ist genau der Punkt: ohne
  // diesen Riegel merkt man es nicht — die Lane wird umso grüner, je kaputter
  // die Seite ist.
  const absturz = await page.locator('[data-testid="error-boundary"]').count();
  if (absturz > 0) {
    const details = await page.locator('[data-testid="error-boundary"] p').allTextContents();
    expect(
      details.join(' | '),
      `${route} zeigt die Fehlergrenze statt der Seite. axe prüft dann eine
Fehlermeldung und meldet sie als sauber.`
    ).toBe('');
  }

  // Das Cookie-Banner liegt sonst über der Seite. Es steht in `index.html`,
  // nicht in React, und lässt sich nur über den Schlüssel wegbekommen, den es
  // wirklich liest — siehe apiFixtures.
  expect(
    await page.locator('#terms-banner:visible').count(),
    `${route}: das Cookie-Banner liegt über der Seite.`
  ).toBe(0);

  // Ein Hinweis in Rot oder Gelb heißt hier fast immer: eine Fixture-Antwort
  // hat nicht die Form, die der Aufrufer erwartet. Ohne diesen Riegel meldet
  // die Lane das als Kontrastverstoß der Oberfläche — ein Befund über das
  // Prüfmittel, der wie ein Befund über das Produkt aussieht. Genau so hätte
  // diese Fassung 11 von 13 Routen zu Unrecht gerügt.
  // `allTextContents()` und nicht `first().textContent()`: letzteres wartet auf
  // ein Element, das im Gutfall nie kommt — 30 Sekunden Leerlauf je Route.
  const hinweise = await page
    .locator('[data-sonner-toast][data-type="error"], [data-sonner-toast][data-type="warning"]')
    .allTextContents();
  expect(
    hinweise,
    `${route} zeigt einen Fehler- oder Warnhinweis. Das ist in aller Regel eine
fehlende oder falsch geformte Antwort in apiFixtures.ts, kein Befund über die
Oberfläche.`
  ).toEqual([]);
}

/**
 * Flächen, die erst nach einem Klick im DOM stehen.
 *
 * Der Grund für diesen Block: die Routen-Prüfungen oben messen den Zustand
 * direkt nach dem Laden. Menüs, Dialoge und Blätter sind zu diesem Zeitpunkt
 * **gar nicht da** — Radix rendert sie in ein Portal, und zwar erst beim
 * Öffnen. `/chat` steht seit jeher in `ROUTES` und meldete trotzdem nie etwas
 * über das Plusmenü, weil die Lane nie eines geöffnet hat. Ein grüner Haken
 * über eine Fläche, die nicht im DOM war, ist dieselbe Fehlerklasse wie die
 * übersprungenen Prüfungen weiter oben: er sieht aus wie eine Zusage.
 *
 * Dasselbe gilt für ein Tab-Panel, das nicht obenauf liegt: Radix hängt es ab.
 * `/uebersetzer` stand hier und meldete nie etwas über den Dokument-Tab — dort
 * saß eine Ablegefläche, die axe als `nested-interactive` ablehnt, und die
 * Lane ist nie hingegangen. Deshalb trägt jeder Eintrag seinen eigenen
 * `oeffnen`-Schritt statt eines festen Klicks aufs Plusmenü.
 *
 * Gemessen wird nur die Überlagerung (`include`), nicht die ganze Seite —
 * sonst meldet jeder Eintrag hier die Routen-Befunde ein zweites Mal und der
 * Fehlertext zeigt nicht mehr auf die Fläche, um die es geht.
 *
 * Beide Breiten sind nötig, weil `ResponsiveMenu` an `(width < 48rem)` in zwei
 * verschiedene Bäume verzweigt: Desktop bekommt Radix' `menuitemcheckbox`
 * geschenkt, das Blatt zeichnet seinen An/Aus-Zustand mit zwei divs und trägt
 * `role="switch"` + `aria-checked` von Hand (`ResponsiveMenuToggle`). Genau
 * die handgeschriebene Zusage braucht eine Messung.
 */
const OVERLAYS = [
  {
    name: 'Plusmenü (Desktop-Dropdown)',
    route: '/chat',
    viewport: { width: 1280, height: 720 },
    // Radix' DropdownMenuContent as a whole: with the search field it is a
    // dialog around the `role="menu"`, and the field must be scanned too.
    scope: '[data-radix-menu-content]',
    oeffnen: (page: Page) => page.getByRole('button', { name: 'Aktionen und Modus' }).click(),
    // `scrollable-region-focusable` trifft hier zu und ist trotzdem kein
    // Hindernis. Der Befund stimmt im DOM: `DropdownMenuContent` trägt
    // `overflow-y-auto` und eine gedeckelte Höhe, und seit dem Umbau ist die
    // Liste bei 720 px Fensterhöhe länger als der Deckel. Die Regel verlangt
    // dann `tabindex="0"` am Rollbereich — sie kennt nur Tab.
    //
    // Ein Menü wird aber nicht mit Tab durchlaufen, sondern mit den Pfeiltasten
    // (roving tabindex, WAI-ARIA Menu Pattern): der Rollbereich ist genau ein
    // Tabstopp, und der Browser rollt den fokussierten Eintrag ins Bild. Ein
    // zusätzlicher Tabstopp am Container wäre eine Verschlechterung.
    //
    // Deshalb steht die Regel hier ab — aber NICHT auf Zuruf: der Test unten
    // fährt mit der Tastatur ans Listenende und belegt, was die Regel bezweifelt.
    // Fällt das weg, ist die Ausnahme unbelegt und muss neu verhandelt werden.
    disableRules: ['scrollable-region-focusable'],
  },
  {
    name: 'Plusmenü (mobiles Blatt)',
    route: '/chat',
    viewport: { width: 390, height: 844 },
    // Das Blatt ist ein Radix-Dialog, siehe ResponsiveMenu.
    scope: '[role="dialog"]',
    oeffnen: (page: Page) => page.getByRole('button', { name: 'Aktionen und Modus' }).click(),
    disableRules: [],
  },
  {
    // Der Tab, auf dem die Ablegefläche sitzt. Gemessen wird nur das sichtbare
    // Panel: die abgehängten tragen `hidden` und gehören nicht zur Aussage.
    name: 'Übersetzer: Dokument-Tab',
    route: '/uebersetzer',
    viewport: { width: 1280, height: 720 },
    scope: '[role="tabpanel"]:not([hidden])',
    oeffnen: (page: Page) => page.getByRole('tab', { name: 'Dokument' }).click(),
    disableRules: [],
  },
  {
    name: 'Übersetzer: Bild-Tab',
    route: '/uebersetzer',
    viewport: { width: 1280, height: 720 },
    scope: '[role="tabpanel"]:not([hidden])',
    oeffnen: (page: Page) => page.getByRole('tab', { name: 'Bild' }).click(),
    disableRules: [],
  },
];

test.describe('Barrierefreiheit: Überlagerungen', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  // Auch die Überlagerungen laufen in beiden Farbmodi. Sie sind der Ort, an dem
  // ein einseitiges Farbtoken am ehesten durchrutscht: ein Menü liegt über der
  // Seite, hat eigene Flächen- und Randfarben und wird von keiner
  // Routen-Prüfung erfasst.
  for (const theme of THEMES) {
    test.describe(modusName(theme), () => {
      test.use({ colorScheme: theme });

      for (const overlay of OVERLAYS) {
        test(`${overlay.name} hat keine WCAG-2.2-AA-Verstöße`, async ({ page }) => {
          // Vor dem Laden: `useIsMobile` liest die Breite schon im ersten Frame
          // (`useSyncExternalStore`), ein späterer Wechsel würde die falsche
          // Verzweigung messen.
          await page.setViewportSize(overlay.viewport);
          await gotoAuthenticated(page, theme, overlay.route);

          await overlay.oeffnen(page);

          const inhalt = page.locator(overlay.scope);
          await expect(
            inhalt,
            `${overlay.name}: die Überlagerung ist nach dem Klick nicht erschienen —
ohne sie prüft axe eine leere Auswahl und meldet null Verstöße.`
          ).toBeVisible();
          // Radix blendet mit einer Opazitäts-Animation ein. Währenddessen misst
          // `color-contrast` Zwischenwerte und meldet Funde, die nach dem Einblenden
          // nicht mehr existieren.
          await page.waitForTimeout(500);

          const builder = wcagAxe(page).include(overlay.scope);
          if (overlay.disableRules.length) builder.disableRules(overlay.disableRules);

          const { violations } = await builder.analyze();

          expect(
            violations.map((v) => ({
              rule: v.id,
              impact: v.impact,
              hilfe: v.helpUrl,
              stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
              // Axes eigene Begründung, und die ist der Unterschied zwischen
              // „irgendwo stimmt ein Kontrast nicht" und einem Befund, mit dem
              // man arbeiten kann: sie nennt die gemessenen Farben und das
              // Verhältnis. Ohne sie stand im CI-Log nur ein Klassenname, und
              // die Ursache (eine Überlagerung, die sich in die Messung
              // schob) war von einem echten Mangel nicht zu unterscheiden.
              messwerte: v.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 300),
            }))
          ).toEqual([]);
        });
      }
    });
  }

  // Einfarbig, und mit Absicht: hier geht es um Tastaturführung, nicht um
  // Farben. Ein zweiter Durchlauf im Dunkelmodus prüfte exakt dieselbe Sache.
  test('das Ende des Dropdowns ist mit der Tastatur erreichbar', async ({ page }) => {
    // Der Beleg für die abgeschaltete Regel oben. Geprüft wird nicht, ob ein
    // `tabindex` irgendwo steht, sondern die Sache selbst: kommt man ans untere
    // Ende der Liste, obwohl sie über den Deckel hinausragt?
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoAuthenticated(page, 'light', '/chat');

    await page.getByRole('button', { name: 'Aktionen und Modus' }).click();
    const menu = page.locator('[role="menu"]');
    await expect(menu).toBeVisible();

    // Radix fokussiert beim Öffnen per Zeiger den Container, nicht einen
    // Eintrag. Pfeil-hoch springt von dort ans ENDE der Liste — also genau in
    // den Bereich, den die Regel für unerreichbar hält.
    await page.keyboard.press('ArrowUp');

    const eintraege = menu.locator('[role^="menuitem"]');
    const letzter = eintraege.last();
    await expect(
      letzter,
      `Pfeil-hoch hat den letzten Eintrag des Plusmenüs nicht fokussiert. Damit
ist die Ausnahme für scrollable-region-focusable nicht mehr belegt: entweder
ist die Tastaturführung kaputt, oder das Menü endet nicht mehr auf einem
Eintrag (ein Fußtext als letztes Kind reicht dafür schon).`
    ).toBeFocused();

    // Und der Eintrag muss auch sichtbar sein, nicht nur fokussiert — sonst
    // hätte der Rollbereich den Fokus zwar, zeigte ihn aber nicht.
    await expect(letzter).toBeInViewport();
  });
});

/**
 * Der Beleg, dass eine Parameter-Route ihren Inhalt zeigt und nicht „nicht
 * gefunden", einen Leerzustand oder das Skelett: ein Text aus dem festen
 * Datenstand. Auch der Wert eines Eingabefelds zählt — ein Bearbeiten-Formular
 * zeigt den Titel nur dort.
 */
async function inhaltBelegen(page: Page, route: string, inhalt: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          (text) =>
            document.body.innerText.includes(text) ||
            [...document.querySelectorAll<HTMLInputElement>('input, textarea')].some((feld) =>
              feld.value.includes(text)
            ),
          inhalt
        ),
      {
        message: `${route} zeigt „${inhalt}" nicht. Ohne den Inhalt aus apiFixtures.ts
misst axe einen Leer- oder Fehlerzustand und meldet ihn als sauber.`,
        timeout: 15_000,
      }
    )
    .toBe(true);
}

/**
 * Seitenstruktur (WCAG 1.3.1, 2.4.1): genau ein `<main>`, unterscheidbare
 * Landmarks. axe führt diese Regeln unter `best-practice`, deshalb laufen sie
 * NICHT im Tag-Satz oben — der soll Normverstöße von Empfehlungen trennen. Hier
 * stehen sie getrennt und namentlich, weil die Selbstauskunft „uneinheitliche
 * Seitenstruktur" als offene Lücke führt. Gemessen auf derselben geladenen Seite
 * wie die WCAG-Prüfung, nur hell: Landmarks hängen nicht am Farbmodus.
 */
const STRUKTUR_REGELN = ['landmark-one-main', 'landmark-no-duplicate-main', 'landmark-unique'];

async function strukturPruefen(page: Page, route: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page, axeSource: AXE_SOURCE })
    .withRules(STRUKTUR_REGELN)
    .analyze();
  expect
    .soft(
      violations.map((v) => ({
        rule: v.id,
        stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
      })),
      `${route}: genau ein main und eindeutige Landmarks`
    )
    .toEqual([]);
}

test.describe('Barrierefreiheit (WCAG 2.2 AA)', () => {
  test.skip(
    !BYPASS_AKTIV,
    'VITE_E2E_AUTH_BYPASS ist nicht gesetzt — ohne das Flag im Dev-Server prüft die Lane 19× die Loginseite.'
  );

  for (const theme of THEMES) {
    test.describe(modusName(theme), () => {
      test.use({ colorScheme: theme });

      for (const { url: route, inhalt } of GEMESSEN) {
        test(`${route} hat keine WCAG-2.2-AA-Verstöße`, async ({ page }) => {
          await gotoAuthenticated(page, theme, route);
          if (inhalt) await inhaltBelegen(page, route, inhalt);
          await animationenAbwarten(page);

          if (theme === 'light') await strukturPruefen(page, route);

          const builder = wcagAxe(page);
          const known = bekannteAusnahmen(theme, route);
          if (known.length) builder.disableRules(known);

          const { violations } = await builder.analyze();

          // Bei Verstößen die betroffenen Selektoren mit ausgeben — eine reine
          // Regel-ID schickt die nächste Person auf die Suche.
          expect(
            violations.map((v) => ({
              rule: v.id,
              impact: v.impact,
              hilfe: v.helpUrl,
              stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
              // Axes eigene Begründung, und die ist der Unterschied zwischen
              // „irgendwo stimmt ein Kontrast nicht" und einem Befund, mit dem
              // man arbeiten kann: sie nennt die gemessenen Farben und das
              // Verhältnis. Ohne sie stand im CI-Log nur ein Klassenname, und
              // die Ursache (eine Überlagerung, die sich in die Messung
              // schob) war von einem echten Mangel nicht zu unterscheiden.
              messwerte: v.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 300),
            }))
          ).toEqual([]);
        });
      }
    });
  }
});

/**
 * Weiterleitungen (`AUSGENOMMEN`, Art `weiterleitung`). Sie werden nicht mit axe
 * gemessen — sie zeigen keine eigene Seite —, aber jede wird besucht, und sie
 * muss auf einer Route landen, die gemessen wird: hier in `GEMESSEN` oder in
 * einem eigenen Block. Sonst wäre eine Weiterleitung auf eine nie geprüfte Seite
 * eine stille Lücke, und eine kaputte Weiterleitung fiele niemandem auf.
 *
 * Einfarbig: geprüft wird die Adresse, nicht die Farbe.
 *
 * Die Adressen werden in EINER geladenen App nacheinander angesteuert
 * (`pushState` + `popstate`, darauf hört der Router wie auf den Zurück-Knopf).
 * Je Adresse neu zu laden prüfte dieselbe Routen-Tabelle und kostete hundertmal
 * den App-Start.
 */
const ZIELE = [
  ...GEMESSEN.map((r) => musterRegex(r.muster)),
  ...Object.entries(AUSGENOMMEN)
    .filter(([, a]) => a.art === 'anderer-block')
    .map(([muster]) => musterRegex(muster)),
].filter((re) => re.source !== '^.*$');

test.describe('Barrierefreiheit: Weiterleitungen', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  const weiterleitungen = Object.entries(AUSGENOMMEN).flatMap(([muster, a]) =>
    a.art === 'weiterleitung' ? [{ muster, url: a.url }] : []
  );
  const GRUPPE = 30;
  for (let start = 0; start < weiterleitungen.length; start += GRUPPE) {
    const gruppe = weiterleitungen.slice(start, start + GRUPPE);
    test(`Weiterleitungen ${start + 1} bis ${start + gruppe.length} landen auf gemessenen Routen`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      // `/sites` leitet nur freigeschaltete Konten weiter (sitesGate).
      await page.addInitScript(() => sessionStorage.setItem('gr.devBypassAdmin', 'true'));
      await gotoAuthenticated(page, 'light', '/apps');
      for (const { muster, url } of gruppe) {
        await page.evaluate((ziel) => {
          history.pushState(null, '', ziel);
          dispatchEvent(new PopStateEvent('popstate', { state: null }));
        }, url);
        const gelandet = () => new URL(page.url()).pathname;
        await expect
          .soft(async () => {
            expect(gelandet(), `${url} ist nicht weitergeleitet worden.`).not.toBe(url);
            expect(
              ZIELE.some((re) => re.test(gelandet())),
              `${url} landet auf ${gelandet()}, und diese Adresse misst kein Block.`
            ).toBe(true);
          }, `${muster} landet auf einer gemessenen Route`)
          .toPass({ timeout: 15_000, intervals: [50] });
      }
    });
  }
});

/**
 * Grünerator Wrapped, jede Folie einzeln. Die Routen-Prüfung oben sieht nur die
 * Titelfolie: die übrigen liegen im DOM, sind aber `inert`, bis die Person sie
 * mit Taste, Rad oder Wischen erreicht — axe misst sie dort nicht. Deshalb geht
 * dieser Block die Folien mit der Pfeiltaste durch und prüft jede nach dem
 * Umblättern. Es gibt keinen Selbstablauf (kein `setInterval` im Feature), also
 * keinen Bedarf für einen Pause-Schalter nach 2.2.2.
 */
test.describe('Barrierefreiheit: Wrapped, jede Folie', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  // Hell und dunkel, Desktop und Handy: jede Folie in jeder Kombination (#6271).
  for (const theme of THEMES) {
    for (const [name, viewport] of [
      ['Desktop', { width: 1280, height: 720 }],
      ['Handy', { width: 375, height: 812 }],
    ] as const) {
      for (const route of ['/wrapped', '/wrapped/berlin']) {
        test(`${route} (${modusName(theme)}, ${name}): jede Folie ohne Verstöße`, async ({
          browser,
        }) => {
          test.setTimeout(180_000);
          const context = await browser.newContext({ colorScheme: theme, viewport });
          const page = await context.newPage();
          try {
            await gotoAuthenticated(page, theme, route);
            const ids = await page
              .locator('[data-slide-id]')
              .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.slideId ?? ''));
            expect(ids.length, `${route} rendert keine Folien.`).toBeGreaterThan(5);
            const funde: unknown[] = [];
            for (const id of ids) {
              await ruheAbwarten(page, 1800);
              await animationenAbwarten(page);
              const { violations } = await wcagAxe(page).analyze();
              for (const v of violations) {
                funde.push({
                  folie: id,
                  rule: v.id,
                  stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 3),
                  messwerte: v.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 250),
                });
              }
              await page.keyboard.press('ArrowDown');
            }
            expect(funde).toEqual([]);
          } finally {
            await context.close();
          }
        });
      }
    }
  }
});

/**
 * Canvas-Editor (`/mobile-editor`): die Seite wird per `postMessage` befüllt
 * (`INIT_DATA`), wie es die App-WebView tut — der Editor braucht dafür kein
 * Backend. Geprüft wird über den Barrierefreiheitsbaum, nie über Konva-
 * Interna oder Pixel: Ebenen-Liste, Seiten-Gruppe, Live-Region.
 *
 * Das Bereitschaftssignal ist die Seiten-Gruppe, NICHT ein `<canvas>`: ein
 * Lade-Canvas steht schon da, solange „Lade Editor…" noch läuft, und axe
 * würde den Platzhalter messen.
 */
async function openCanvasEditor(page: Page, theme: Theme): Promise<void> {
  await page.addInitScript((gewuenscht) => {
    localStorage.setItem('termsAccepted', 'true');
    localStorage.setItem('analyticsConsent', 'false');
    localStorage.setItem(
      'themePreference',
      JSON.stringify({ value: gewuenscht, timestamp: Date.now() })
    );
  }, theme);
  // Per Prädikat, nie per `**/api/**`-Glob: der Glob trifft auch Vite-Module
  // unter `/src/api/…` und tötet den Bundle.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
  );
  await page.goto('/mobile-editor', { waitUntil: 'networkidle' });

  const nachricht = JSON.stringify({
    type: 'INIT_DATA',
    payload: {
      type: 'dreizeilen',
      formData: { line1: 'Klimaschutz', line2: 'jetzt', line3: 'handeln' },
      modifications: null,
    },
  });
  const seite = page.getByRole('group', { name: 'Seite 1' });
  // Die Nachricht kann vor dem Zuhörer eintreffen; so lange wiederholen.
  await expect(async () => {
    await page.evaluate((m) => window.postMessage(m, '*'), nachricht);
    await expect(seite).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 45_000 });
  await expect(page.getByText('Lade Editor')).toHaveCount(0);
}

test.describe('Barrierefreiheit: Canvas-Editor', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  for (const [name, viewport] of [
    ['Desktop', { width: 1400, height: 900 }],
    ['mobil', { width: 390, height: 844 }],
  ] as const) {
    test(`der geladene Editor hat keine WCAG-2.2-AA-Verstöße (hell, ${name})`, async ({ page }) => {
      // Vor dem Laden: `useIsCanvasMobile` liest die Breite im ersten Frame.
      await page.setViewportSize(viewport);
      await openCanvasEditor(page, 'light');
      await page.waitForTimeout(500);

      // `react-scan` ist ein Dev-Werkzeug des Vite-Servers, kein Teil des Produkts.
      const { violations } = await wcagAxe(page).exclude('#react-scan-root').analyze();
      expect(
        violations.map((v) => ({
          rule: v.id,
          impact: v.impact,
          stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
          messwerte: v.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 300),
        }))
      ).toEqual([]);
    });
  }

  // Tastatur-Szenario, ohne Maus nach dem Aufbau: Sprunglink → Ebenen →
  // Text wählen → Enter bearbeitet → tippen → Escape → Entf → Rückgängig.
  test('Ebenen, Textbearbeitung, Löschen und Rückgängig laufen per Tastatur', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await openCanvasEditor(page, 'light');

    // Aufbau mit der Maus: die Vorlage „dreizeilen" hat nur einen Balken, aber
    // keinen Text. Der Titel ist die einzige Stelle, die einen bearbeitbaren
    // Text liefert.
    await page.getByRole('button', { name: 'Text hinzufügen' }).click();
    await page.getByRole('button', { name: 'Titel', exact: true }).click();

    const bereich = page.getByRole('img', { name: /^Seite 1:/ });
    await expect(bereich).toHaveAttribute('aria-label', /Text: Neue Überschrift/);
    const ansage = page.locator('[role="status"][aria-live="polite"]').filter({ hasText: /./ });

    // Sprunglink: ein Button, der erst bei Fokus sichtbar wird.
    const sprung = page.getByRole('button', { name: 'Zu den Ebenen' });
    await sprung.focus();
    await expect(sprung).toBeFocused();
    await page.keyboard.press('Enter');

    const ebenen = page.getByRole('listbox', { name: 'Ebenen' });
    await expect(ebenen).toBeVisible();
    const text = page.getByRole('option', { name: /^Text: Neue Überschrift/ });
    await expect(text).toBeFocused();

    // Pfeil wählt: runter und wieder hoch landet auf dem Text.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await expect(text).toHaveAttribute('aria-selected', 'true');

    // Enter öffnet den Text-Editor.
    await page.keyboard.press('Enter');
    const feld = page.getByRole('textbox', { name: 'Text bearbeiten' });
    await expect(feld).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Hallo Welt');
    await expect(feld).toHaveText('Hallo Welt');

    // Escape übernimmt, schließt und gibt den Fokus an den Ebenen-Eintrag zurück.
    await page.keyboard.press('Escape');
    const umbenannt = page.getByRole('option', { name: /^Text: Hallo Welt/ });
    await expect(umbenannt).toBeFocused();
    await expect(bereich).toHaveAttribute('aria-label', /Text: Hallo Welt/);

    // Entf: Element weg, Ansage, Fokus bleibt in der Liste.
    await page.keyboard.press('Delete');
    await expect(ansage.filter({ hasText: 'Gelöscht: Text: Hallo Welt' })).toHaveCount(1);
    await expect(umbenannt).toHaveCount(0);
    await expect(bereich).not.toHaveAttribute('aria-label', /Hallo Welt/);
    await expect(ebenen.getByRole('option').first()).toBeFocused();

    // Mod+Z holt es zurück.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(ansage.filter({ hasText: 'Rückgängig gemacht' })).toHaveCount(1);
    await expect(bereich).toHaveAttribute('aria-label', /Text: Hallo Welt/);
  });
});

/**
 * Umbruch (WCAG 1.4.10) und Textabstände (1.4.12).
 *
 * 320 CSS-Pixel Breite entsprechen 1280 px bei 400 % Zoom — die Breite, an der
 * 1.4.10 misst. Geprüft wird, dass die SEITE nicht seitlich scrollt; ein
 * eigener Rollbereich (Tabelle, Karussell, Kanban-Spalten) darf es, denn den
 * nimmt 1.4.10 ausdrücklich aus. Gemeldet werden deshalb nur Elemente, die
 * über den rechten Rand ragen und in keinem waagrecht rollenden Vorfahren
 * liegen — ohne diese Ausnahme wäre jede Tabelle ein Befund.
 *
 * Für 1.4.12 setzt die zweite Messung die Abstände aus dem Kriterium als
 * `!important` (Zeilenhöhe 1,5, Absatzabstand 2, Buchstaben 0,12, Wörter 0,16)
 * und misst dasselbe. Abgeschnittener Text in fester Höhe sieht diese Messung
 * NICHT — sie belegt nur, dass nichts aus der Seite herausläuft.
 */
const TEXTABSTAND_CSS = `*:not(svg *) { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
p { margin-bottom: 2em !important; }`;

async function ueberstand(
  page: Page
): Promise<{ seite: number; breite: number; stellen: string[] }> {
  return page.evaluate(() => {
    const breite = document.documentElement.clientWidth;
    const rolltWaagrecht = (el: Node | null): boolean => {
      for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (
          (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') &&
          p !== document.body &&
          p !== document.documentElement
        )
          return true;
      }
      return false;
    };
    const stellen: string[] = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.right <= breite + 1) continue;
      if (getComputedStyle(el).position === 'fixed') continue;
      if (rolltWaagrecht(el)) continue;
      const name = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/).slice(0, 3).join('.')}` : ''}`;
      // Der Text macht aus einem Klassennamen eine Stelle im Code.
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      stellen.push(`${name} (rechts ${Math.round(r.right)} px)${text ? ` „${text}“` : ''}`);
      if (stellen.length >= 5) break;
    }
    // Ein langes Wort läuft aus seinem Kasten, ohne dass der Kasten breiter
    // wird — dann steht kein Element über dem Rand, nur sein Text.
    const texte = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = texte.nextNode(); n && stellen.length < 5; n = texte.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.right <= breite + 1) continue;
      const el = n.parentElement;
      if (!el || getComputedStyle(el).position === 'fixed' || rolltWaagrecht(n)) continue;
      const text = (n.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      stellen.push(
        `Text in ${el.tagName.toLowerCase()} (rechts ${Math.round(r.right)} px) „${text}“`
      );
    }
    return { seite: document.documentElement.scrollWidth, breite, stellen };
  });
}

test.describe('Barrierefreiheit: Umbruch bei 320 px und Textabstände', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');
  // UTC, nicht die Zeitzone der Maschine: `/login` fragt außerhalb deutscher
  // und österreichischer Zeitzonen nach dem Land und zeigt zwei Knöpfe statt
  // einem. Das ist die breitere Fassung, und nur sie lief in CI über den Rand.
  test.use({ colorScheme: 'light', viewport: { width: 320, height: 640 }, timezoneId: 'UTC' });

  for (const { url: route, inhalt } of ROUTES) {
    test(`${route} rollt bei 320 px nicht seitlich, auch mit Textabständen`, async ({ page }) => {
      await gotoAuthenticated(page, 'light', route);
      if (inhalt) await inhaltBelegen(page, route, inhalt);
      for (const abstand of [false, true]) {
        if (abstand) {
          await page.addStyleTag({ content: TEXTABSTAND_CSS });
          await page.waitForTimeout(300);
        }
        const m = await ueberstand(page);
        expect
          .soft(
            { seite: m.seite, stellen: m.stellen },
            `${route} ist ${abstand ? 'mit Textabständen ' : ''}${m.seite} px breit bei ${m.breite} px Fenster.`
          )
          .toEqual({ seite: m.breite, stellen: [] });
      }
    });
  }
});

/**
 * Text vergrößern auf 200 % (WCAG 1.4.4), gemessen als Browser-Zoom: 1280×720
 * bei 200 % sind 640×360 CSS-Pixel. Das ist ein anderer Bereich der Haltepunkte
 * als 320 px — Tablet-Layouts mit Seitenleiste, die bei 320 px schon gestapelt
 * sind. Gemessen wird dasselbe wie oben: nichts ragt aus der Seite. Text, der
 * in einer festen Höhe abgeschnitten wird, sieht auch diese Messung nicht.
 */
test.describe('Barrierefreiheit: 200 % Zoom', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');
  test.use({ colorScheme: 'light', viewport: { width: 640, height: 360 }, timezoneId: 'UTC' });

  for (const { url: route, inhalt } of ROUTES) {
    test(`${route} rollt bei 200 % Zoom nicht seitlich`, async ({ page }) => {
      await gotoAuthenticated(page, 'light', route);
      if (inhalt) await inhaltBelegen(page, route, inhalt);
      const m = await ueberstand(page);
      expect(
        { seite: m.seite, stellen: m.stellen },
        `${route} ist ${m.seite} px breit bei ${m.breite} px Fenster.`
      ).toEqual({ seite: m.breite, stellen: [] });
    });
  }
});

/**
 * Zustände statt Ladebilder (#6267). Die Routen-Prüfungen oben sehen jede
 * Seite genau einmal: direkt nach dem Laden. Ein Fehlerhinweis, ein Toast, ein
 * laufender Upload oder eine Antwort, die gerade entsteht, stehen dann noch gar
 * nicht im DOM — und eine Lane, die sie nie herstellt, meldet über sie nichts,
 * auch nicht „sauber".
 *
 * Jeder Eintrag stellt seinen Zustand selbst her (Klick, Tastatur, gehaltene
 * Antwort) und belegt danach mit einem `expect`, dass er wirklich da ist —
 * sonst prüft axe die Seite ohne ihn und meldet null Verstöße. Gemessen wird
 * nur `scope`, damit ein Befund auf die Fläche zeigt, um die es geht.
 *
 * Halten statt Liefern: `page.route()` beantwortet eine Anfrage nur ganz oder
 * gar nicht. Für „während" bleibt die Anfrage deshalb unbeantwortet — die
 * Oberfläche zeigt dann genau den Zwischenzustand, den Menschen auch sehen,
 * solange der Server rechnet.
 */
interface Zustand {
  name: string;
  route: string;
  scope: string;
  herstellen: (page: Page) => Promise<void>;
}

/** Eine SSE-Antwort, wie `parseSSEStream` sie liest: `event:` + `data:` je Ereignis. */
function sse(ereignisse: Array<[string, unknown]>): string {
  return ereignisse.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
}

async function chatFrageStellen(page: Page): Promise<void> {
  const eingabe = page.getByRole('textbox').first();
  await eingabe.click();
  await eingabe.fill('Was steht im Antrag zur Verkehrswende?');
  await page.keyboard.press('Enter');
}

async function dateiAblegen(page: Page): Promise<void> {
  // Die Mediathek nimmt Dateien nur per Ablegen an; ein Drop mit echter
  // `DataTransfer` ist derselbe Weg wie mit der Maus.
  await page
    .locator('main [class*="relative flex flex-col"]')
    .first()
    .evaluate((ziel) => {
      const daten = new DataTransfer();
      daten.items.add(new File(['GIF89a'], 'pruefbild.gif', { type: 'image/gif' }));
      for (const typ of ['dragenter', 'dragover', 'drop'] as const) {
        ziel.dispatchEvent(
          new DragEvent(typ, { bubbles: true, cancelable: true, dataTransfer: daten })
        );
      }
    });
}

/**
 * Die Einstellungen sind ein Dialog, keine Seite: `/settings/<bereich>` öffnet
 * ihn und leitet auf `/start` weiter. Jeder Bereich ist ein eigener Zustand —
 * Radix hängt die nicht gewählten Bereiche ab, ein einziger Lauf sähe also nur
 * „Allgemein". `onboarding` fehlt: ohne offene Einrichtung fällt der Dialog
 * selbst auf „Allgemein" zurück.
 */
const EINSTELLUNGEN = [
  'allgemein',
  'konto',
  'hintergrund',
  'personalisierung',
  'rollen',
  'landesverband',
  'erinnerungen',
  'friends',
  'benachrichtigungen',
  'reisekosten',
  'konnektoren',
  'wolke',
  'datenschutz',
  'nutzung',
  'support',
] satisfies Exclude<SettingsTab, 'onboarding'>[];

const ZUSTAENDE: Zustand[] = [
  ...EINSTELLUNGEN.map((bereich): Zustand => ({
    name: `Einstellungen: ${bereich}`,
    route: '/start',
    scope: '[role="dialog"]',
    herstellen: async (page) => {
      // Clientseitig navigieren statt `page.goto`: jeder Seitenaufruf lädt die
      // ganze App neu, und zwei davon sprengten in CI das Zeitbudget (Lauf
      // 47702782135). `/settings/:tab` direkt anzusteuern geht nicht, die Route
      // leitet auf /start weiter und `gotoAuthenticated` lehnt das ab.
      await page.evaluate((pfad) => {
        window.history.pushState({}, '', pfad);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, `/settings/${bereich}`);
      await expect(page.locator('[role="dialog"]')).toBeVisible({ timeout: 15_000 });
      // Der Bereich wird nachgeladen; erst sein Inhalt ist die Aussage.
      await page.waitForLoadState('load');
      await page.waitForTimeout(1000);
      if (bereich === 'konto') {
        // Den Benutzernamen kennt nur die Profil-Antwort. Das `<dl>` allein stünde
        // auch kurz aus `placeholderData` da, bevor „Erneut laden" es ersetzt.
        await expect(page.locator('[role="dialog"] dl')).toContainText(`@${PROFIL_BENUTZERNAME}`, {
          timeout: 15_000,
        });
      }
    },
  })),
  {
    name: 'Menü (Dokumentoptionen im Workplace)',
    route: '/workplace',
    scope: '[role="menu"]',
    herstellen: async (page) => {
      await page.getByRole('button', { name: 'Dokumentoptionen' }).first().click();
    },
  },
  {
    // `/sites` leitet hierher weiter; Karten und Chatbots sieht nur ein freigeschaltetes Konto.
    name: 'Websites im Workplace',
    route: '/workplace',
    scope: 'main',
    herstellen: async (page) => {
      await page.evaluate(() => sessionStorage.setItem('gr.devBypassAdmin', 'true'));
      await page.goto('/sites', { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/\/workplace\?typ=site$/, { timeout: 15_000 });
      await expect(page.getByRole('link', { name: /Prüf-Site/ })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Chatbots' })).toBeVisible();
    },
  },
  {
    name: 'Toast (Rückgängig nach dem Löschen)',
    route: '/workplace',
    scope: '[data-sonner-toast]',
    herstellen: async (page) => {
      await page.getByRole('button', { name: 'Dokumentoptionen' }).first().click();
      // Der Workplace löscht ohne Rückfrage in den Papierkorb; der Toast bietet „Rückgängig“.
      await page.getByRole('menuitem', { name: /Löschen|Papierkorb/ }).click();
      await expect(page.locator('[data-sonner-toast]')).toBeVisible();
    },
  },
  {
    name: 'Formular mit Feldfehlern (neues Rezept, leer gespeichert)',
    route: '/projekte/rezept/neu',
    scope: 'main',
    herstellen: async (page) => {
      await page.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(page.locator('main .text-destructive').first()).toBeVisible();
    },
  },
  {
    name: 'Upload läuft (Mediathek)',
    route: '/workplace',
    scope: 'main',
    herstellen: async (page) => {
      // Unbeantwortet lassen: der Eintrag bleibt auf „lädt hoch".
      await page.route(
        (url) => url.pathname.endsWith('/media/upload'),
        () => undefined
      );
      await dateiAblegen(page);
      await expect(page.getByText('pruefbild.gif')).toBeVisible();
    },
  },
  {
    name: 'Upload fertig (Mediathek)',
    route: '/workplace',
    scope: 'main',
    herstellen: async (page) => {
      await page.route(
        (url) => url.pathname.endsWith('/media/upload'),
        (route) => route.fulfill({ json: { success: true, data: [] } })
      );
      await dateiAblegen(page);
      await expect(page.getByText('Hochgeladen', { exact: false }).first()).toBeVisible();
    },
  },
  {
    name: 'Chat, während die Antwort entsteht',
    route: '/chat',
    scope: 'main',
    herstellen: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/chat-graph/stream',
        () => undefined
      );
      await chatFrageStellen(page);
      await expect(page.getByRole('button', { name: /Stopp|Abbrechen|Anhalten/ })).toBeVisible();
    },
  },
  {
    name: 'Chat, nachdem die Antwort da ist',
    route: '/chat',
    scope: 'main',
    herstellen: async (page) => {
      await page.route(
        (url) => url.pathname === '/api/chat-graph/stream',
        (route) =>
          route.fulfill({
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
            body: sse([
              ['response_start', {}],
              ['text_delta', { text: 'Der Antrag fordert **mehr Busverbindungen** auf dem Land.' }],
              ['done', {}],
            ]),
          })
      );
      await chatFrageStellen(page);
      await expect(page.getByText('mehr Busverbindungen')).toBeVisible();
    },
  },
];

test.describe('Barrierefreiheit: Zustände', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  for (const theme of THEMES) {
    test.describe(modusName(theme), () => {
      test.use({ colorScheme: theme });

      for (const zustand of ZUSTAENDE) {
        test(`${zustand.name} hat keine WCAG-2.2-AA-Verstöße`, async ({ page }) => {
          await gotoAuthenticated(page, theme, zustand.route);
          await zustand.herstellen(page);

          const inhalt = page.locator(zustand.scope).first();
          await expect(
            inhalt,
            `${zustand.name}: der Zustand ist nicht erschienen — axe würde eine
leere Auswahl prüfen und null Verstöße melden.`
          ).toBeVisible();
          // Radix und Sonner blenden mit Opazität ein, eben freigegebene Knöpfe
          // ebenso; währenddessen misst `color-contrast` Zwischenwerte.
          await animationenAbwarten(page);

          const { violations } = await wcagAxe(page).include(zustand.scope).analyze();
          expect(
            violations.map((v) => ({
              rule: v.id,
              impact: v.impact,
              stellen: v.nodes
                .map(
                  (n) =>
                    n.html.slice(0, 220) +
                    ' || ' +
                    (n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 200)
                )
                .slice(0, 8),
            }))
          ).toEqual([]);
        });
      }
    });
  }
});

/**
 * Die Nicht-gefunden-Seite (#6267). Sie steht nicht in `ROUTES`, weil
 * `gotoAuthenticated()` eine 404 dort zu Recht als Fehler der Lane meldet; hier
 * ist sie das Prüfobjekt, und der Riegel dreht sich um: ohne
 * `.not-found-container` hätte die Prüfung eine andere Seite gemessen.
 */
test.describe('Barrierefreiheit: Nicht-gefunden-Seite', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  for (const theme of THEMES) {
    test.describe(modusName(theme), () => {
      test.use({ colorScheme: theme });

      test('eine unbekannte Adresse hat keine WCAG-2.2-AA-Verstöße', async ({ page }) => {
        await page.addInitScript((gewuenscht) => {
          localStorage.setItem(
            'themePreference',
            JSON.stringify({ value: gewuenscht, timestamp: Date.now() })
          );
        }, theme);
        await installApiFixtures(page);
        await page.goto('/diese-seite-gibt-es-nicht', { waitUntil: 'load' });
        await expect(page.locator('.not-found-container')).toBeVisible({ timeout: 20_000 });
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
        await page.waitForTimeout(500);

        const { violations } = await wcagAxe(page).analyze();
        expect(
          violations.map((v) => ({
            rule: v.id,
            stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
            messwerte: v.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 300),
          }))
        ).toEqual([]);
      });
    });
  }
});

/**
 * Ein Hocuspocus-Ersatz im Testprozess, eingehängt per `page.routeWebSocket()`.
 *
 * Ohne Server bleibt `isSynced` false, und die Lane misst ein leeres Board —
 * grün, ohne eine Karte gesehen zu haben. Der Ersatz spricht gerade so viel
 * vom Protokoll (`@hocuspocus/provider`: Dokumentname, Nachrichtentyp, dann
 * Auth bzw. y-protocols/sync), dass der Client die Karten bekommt: Token
 * quittieren, SyncStep1 mit SyncStep2 beantworten, Updates einspielen.
 * Das Dokument hat dieselbe Gestalt, die `useBoardState` liest: drei
 * Y.Arrays `fields`, `rows`, `views` mit den Objekten aus `boardState`.
 */
const HOCUSPOCUS_AUTH = 2;
const HOCUSPOCUS_SYNC = 0;

function boardDokument(): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => {
    doc.getArray('fields').push(boardState.fields);
    doc.getArray('rows').push(boardState.rows);
    doc.getArray('views').push(boardState.views);
  });
  return doc;
}

/**
 * Ein zweiter Mensch im Dokument: `person(...)` meldet über das Awareness-
 * Protokoll (Nachrichtentyp 1) einen Client mit Namen und Farbe, optional mit
 * Cursor (relative Yjs-Positionen im Dokument des Ersatzes).
 */
interface Mitleser {
  person(
    name: string,
    farbe: string,
    cursor?: { anchor: Y.RelativePosition; head: Y.RelativePosition }
  ): void;
}

async function hocuspocusErsatz(page: Page, doc: Y.Doc): Promise<Mitleser> {
  let verbindung: { name: string; senden: (daten: Buffer) => void } | null = null;
  let naechsteClientId = 900_001;
  await page.routeWebSocket(/\/ws(\?.*)?$/, (ws) => {
    ws.onMessage((nachricht) => {
      const daten = typeof nachricht === 'string' ? Buffer.from(nachricht) : nachricht;
      const decoder = decoding.createDecoder(new Uint8Array(daten));
      const dokumentName = decoding.readVarString(decoder);
      const typ = decoding.readVarUint(decoder);
      verbindung ??= { name: dokumentName, senden: (daten) => ws.send(daten) };

      if (typ === HOCUSPOCUS_AUTH) {
        // Token (Untertyp 0) quittieren: Untertyp 2 = Authenticated + Scope.
        const antwort = encoding.createEncoder();
        encoding.writeVarString(antwort, dokumentName);
        encoding.writeVarUint(antwort, HOCUSPOCUS_AUTH);
        encoding.writeVarUint(antwort, 2);
        encoding.writeVarString(antwort, 'read-write');
        ws.send(Buffer.from(encoding.toUint8Array(antwort)));
      } else if (typ === HOCUSPOCUS_SYNC) {
        const antwort = encoding.createEncoder();
        encoding.writeVarString(antwort, dokumentName);
        encoding.writeVarUint(antwort, HOCUSPOCUS_SYNC);
        const leer = encoding.length(antwort);
        syncProtocol.readSyncMessage(decoder, antwort, doc, 'e2e');
        if (encoding.length(antwort) > leer) ws.send(Buffer.from(encoding.toUint8Array(antwort)));
      }
      // Awareness (1) und alles Übrige braucht dieses Board nicht.
    });
  });
  return {
    person(name, farbe, cursor) {
      if (!verbindung) throw new Error('Noch keine Verbindung: erst die Seite öffnen.');
      const doc2 = new Y.Doc();
      doc2.clientID = naechsteClientId++;
      const awareness = new awarenessProtocol.Awareness(doc2);
      awareness.setLocalState({
        user: { id: `mit-${doc2.clientID}`, name, color: farbe },
        ...(cursor ? { cursor } : {}),
      });
      const antwort = encoding.createEncoder();
      encoding.writeVarString(antwort, verbindung.name);
      encoding.writeVarUint(antwort, 1);
      encoding.writeVarUint8Array(
        antwort,
        awarenessProtocol.encodeAwarenessUpdate(awareness, [doc2.clientID])
      );
      verbindung.senden(Buffer.from(encoding.toUint8Array(antwort)));
    },
  };
}

test.describe('Barrierefreiheit: Board mit Karten', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  for (const theme of THEMES) {
    test.describe(modusName(theme), () => {
      test.use({ colorScheme: theme });

      test('das Kanban mit drei Karten hat keine WCAG-2.2-AA-Verstöße', async ({ page }) => {
        await hocuspocusErsatz(page, boardDokument());
        await gotoAuthenticated(page, theme, `/boards/${FIXTURE_BOARD_ID}`);

        // Ohne diese Zusicherung wäre ein grüner Lauf wertlos: axe misst auf
        // einem leeren Board nichts von dem, wofür dieser Block existiert.
        for (const karte of KARTEN) {
          await expect(
            page.getByText(karte.titel).first(),
            `Die Karte „${karte.titel}" fehlt — das Board wurde nicht synchronisiert.`
          ).toBeVisible({ timeout: 15_000 });
        }

        const { violations } = await wcagAxe(page).analyze();
        expect(
          violations.map((v) => ({
            rule: v.id,
            stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
            messwerte: v.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 300),
          }))
        ).toEqual([]);
      });
    });
  }
});

/**
 * Die Editoren unter `/office/:id`. Ohne Collab-Server standen sie auf
 * „Verbinde mit Server …“; derselbe Hocuspocus-Ersatz wie beim Board liefert
 * ein leeres Dokument, und jeder Editor legt seinen Grundzustand selbst an
 * (leere Seite, `Tabelle1`, Starterfolien). Vor axe wird zugesichert, dass die
 * Bearbeitungsfläche da ist — sonst misst die Lane den Ladebildschirm.
 */
const EDITOR_BEREIT: Record<string, (page: Page) => ReturnType<Page['locator']>> = {
  blank: (page) => page.locator('[contenteditable="true"]').first(),
  sheets: (page) => page.getByText('Tabelle1').first(),
  presentations: (page) => page.getByRole('button', { name: 'Präsentieren' }),
  pdf: (page) => page.getByRole('group', { name: 'Seite 2 von 2' }).first(),
};

/** Leer für Text, Tabelle, Folien (sie legen ihren Grundzustand selbst an); das PDF braucht Seiten. */
function officeYDoc(subtype: string): Y.Doc {
  const doc = new Y.Doc();
  if (subtype !== 'pdf') return doc;
  // Gestalt von `seedPdfYdoc` (@gruenerator/contracts/pdfEditorYdoc, dort `PDF_YDOC_KEYS`):
  // das Paket ist im Playwright-Prozess nicht ohne Build ladbar.
  const eintrag = (wert: object) => new Y.Map<unknown>(Object.entries(wert));
  doc.transact(() => {
    doc.getMap('pdfMeta').set('v', 1);
    doc.getArray('pdfPages').push(pdfEdits.pages.map(eintrag));
    doc.getArray('pdfItems').push(pdfEdits.items.map(eintrag));
    doc.getArray('pdfFields').push(pdfEdits.fields.map(eintrag));
  });
  return doc;
}

test.describe('Barrierefreiheit: Office-Editoren', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  for (const theme of THEMES) {
    test.describe(modusName(theme), () => {
      test.use({ colorScheme: theme });

      for (const dokument of OFFICE_EDITOREN) {
        test(`${dokument.title} (${dokument.document_subtype}) hat keine WCAG-2.2-AA-Verstöße`, async ({
          page,
        }) => {
          await hocuspocusErsatz(page, officeYDoc(dokument.document_subtype));
          await gotoAuthenticated(page, theme, `/office/${dokument.id}`);

          const bereit = EDITOR_BEREIT[dokument.document_subtype];
          if (!bereit)
            throw new Error(`Kein Bereitschaftszeichen für ${dokument.document_subtype}`);
          await expect(
            bereit(page),
            `${dokument.title}: der Editor ist nicht erschienen — axe würde den Ladezustand messen.`
          ).toBeVisible({ timeout: 20_000 });
          await expect(page.getByText(/Verbinde mit Server|wird geladen/)).toHaveCount(0);
          await expect(page.getByText('Lesezugriff')).toHaveCount(0);
          await page.waitForTimeout(500);

          const builder = wcagAxe(page);
          const known = bekannteAusnahmen(theme, `/office/${dokument.id}`);
          if (known.length) builder.disableRules(known);

          const { violations } = await builder.analyze();
          expect(
            violations.map((v) => ({
              rule: v.id,
              stellen: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
              messwerte: v.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 300),
            }))
          ).toEqual([]);
        });
      }
    });
  }
  // WCAG 2.4.11: der schwebende Support-Button darf kein Bedienelement des
  // Editors zudecken. axe sieht das nicht — es prüft Elemente, nicht deren
  // Überlagerung durch ein `fixed`-Element. Im Tabellen-Editor lag er über
  // „Vergrößern“, Zoom-Regler und Blattmenü (#6270).
  for (const dokument of OFFICE_EDITOREN) {
    test(`${dokument.title}: der Support-Button verdeckt kein Bedienelement`, async ({ page }) => {
      await hocuspocusErsatz(page, officeYDoc(dokument.document_subtype));
      await gotoAuthenticated(page, 'light', `/office/${dokument.id}`);
      const bereit = EDITOR_BEREIT[dokument.document_subtype];
      if (!bereit) throw new Error(`Kein Bereitschaftszeichen für ${dokument.document_subtype}`);
      await expect(bereit(page)).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('.feedback-widget-fab')).toBeVisible();

      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const fab = document.querySelector('.feedback-widget-fab');
              if (!fab) return ['kein Support-Button'];
              const f = fab.getBoundingClientRect();
              const bedienbar =
                'button, a[href], input, select, textarea, [role="slider"], [role="button"], [tabindex]:not([tabindex="-1"])';
              return (
                [...document.querySelectorAll<HTMLElement>(bedienbar)]
                  .filter((el) => !fab.contains(el) && !el.contains(fab))
                  // Nur im Dev-Server: der Knopf der TanStack-Devtools.
                  .filter((el) => !el.closest('.tsqd-parent-container'))
                  // Gezählt wird der verdeckte Anteil: 2.4.11 verlangt, dass ein
                  // fokussiertes Element nicht ganz verdeckt ist. Eine Ecke der
                  // Tabellenfläche (ein fokussierbares `<canvas>`) darf unter dem
                  // Knopf liegen, ein Zoom-Regler nicht zur Hälfte.
                  .filter((el) => {
                    const r = el.getBoundingClientRect();
                    if (r.width === 0 || r.height === 0) return false;
                    const w = Math.min(r.right, f.right) - Math.max(r.left, f.left);
                    const h = Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top);
                    if (w <= 0 || h <= 0) return false;
                    return (w * h) / (r.width * r.height) > 0.2;
                  })
                  .map(
                    (el) =>
                      el.getAttribute('aria-label') ||
                      el.textContent?.trim().slice(0, 30) ||
                      `${el.tagName} ${el.className}`.slice(0, 80)
                  )
              );
            }),
          { message: `${dokument.title}: Bedienelemente unter dem Support-Button`, timeout: 3_000 }
        )
        .toEqual([]);
    });
  }
  // WCAG 2.1.2 / 4.1.2: Univer nimmt Tab, Umschalt+Tab, Escape und F6 für die
  // Zellbewegung — ohne Ausgang blieb der Fokus im Raster gefangen, und ein
  // Screenreader hörte weder Zelle noch Inhalt (#6270). Gemessen am echten
  // Univer, weil nur der zeigt, ob unser Listener vor seinem greift.
  test('Tabellenraster: Escape und F6 führen hinaus, Zellen werden angesagt', async ({ page }) => {
    const dokument = OFFICE_EDITOREN.find((d) => d.document_subtype === 'sheets');
    if (!dokument) throw new Error('Kein Tabellen-Dokument in den Fixtures');
    await hocuspocusErsatz(page, new Y.Doc());
    await gotoAuthenticated(page, 'light', `/office/${dokument.id}`);
    await expect(EDITOR_BEREIT.sheets!(page)).toBeVisible({ timeout: 20_000 });
    const zellbezug = page.getByRole('textbox', { name: 'Zellbezug' });
    const polite = page.locator('[data-announcer="polite"]');

    await page.getByRole('button', { name: 'Benannte Bereiche' }).focus();
    await page.keyboard.press('Tab');
    const zelle = page.getByRole('textbox', { name: 'Zelle A1' });
    await expect(zelle).toBeFocused();
    await expect(polite).toHaveText(/^Tabellenraster, A1, leer\. Mit Escape oder F6/);

    await page.keyboard.press('ArrowDown');
    await expect(polite).toHaveText('A2, leer');

    // Formel und Bereich: von A2 aus A2=1, A3=2, A4=SUM(A1:A2). Der Formeltext
    // wird mitgesprochen, Umschalt+Pfeil sagt den markierten Bereich an.
    await page.keyboard.type('1\n2\n=SUM(A1:A2)\n');
    // Das Ergebnis rechnet Univer asynchron; davor liest die Zelle „leer".
    await page.waitForTimeout(500);
    await page.keyboard.press('ArrowUp');
    await expect(polite).toHaveText('A4, 1, Formel =SUM(A1:A2)');
    await page.keyboard.press('Shift+ArrowUp');
    await expect(polite).toHaveText('A3 bis A4 markiert, A4, 1, Formel =SUM(A1:A2)');
    await page.keyboard.press('ArrowDown');

    await page.keyboard.press('Escape');
    await expect(zellbezug).toBeFocused();

    // Zurück ins Raster: Zellbezug → „Benannte Bereiche" → Raster.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox', { name: /^Zelle / })).toBeFocused();
    await page.keyboard.press('F6');
    await expect(zellbezug).toBeFocused();
  });
});

/**
 * PDF-Editor im Browser (#6270): vorher nur jsdom. Tab-Reihenfolge von oben,
 * jeder Stopp hat Rolle und Namen, und unter 768 px bleibt das Umsortieren der
 * Seiten ohne Ziehen erreichbar (die Leiste ist dort `hidden`).
 */
test.describe('Barrierefreiheit: PDF-Editor', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  async function oeffnePdf(page: Page): Promise<void> {
    await hocuspocusErsatz(page, officeYDoc('pdf'));
    await gotoAuthenticated(page, 'light', `/office/${PDF_FIXTURE_ID}`);
    await expect(EDITOR_BEREIT.pdf!(page)).toBeVisible({ timeout: 20_000 });
  }

  test('Tab geht ohne Falle durch alle Stopps, jeder hat einen Namen', async ({ page }) => {
    await oeffnePdf(page);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const stopps: { name: string; unbenannt: boolean }[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      stopps.push(
        await page.evaluate(() => {
          const e = document.activeElement as HTMLElement | null;
          if (!e || e === document.body) return { name: 'BODY', unbenannt: false };
          // Nur im Dev-Server: der Knopf der TanStack-Devtools.
          const name =
            e.getAttribute('aria-label') ||
            (e as HTMLInputElement).labels?.[0]?.textContent?.trim() ||
            e.textContent?.trim() ||
            '';
          return { name: name || e.tagName, unbenannt: !name };
        })
      );
    }
    expect(stopps.filter((s) => s.unbenannt)).toEqual([]);
    const namen = stopps.map((s) => s.name);
    // Die Reihenfolge wiederholt sich: ein Ausgang existiert, nichts hält den Fokus fest.
    expect(namen.filter((n) => n === 'Zurück').length).toBeGreaterThan(1);
    expect(namen).toEqual(expect.arrayContaining(['Zu Seite 1', 'Zu Seite 2', 'Vergrößern']));
  });

  test.describe('unter 768 px', () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test('Seiten lassen sich ohne Ziehen und ohne Dauerleiste umsortieren', async ({ page }) => {
      await oeffnePdf(page);
      const leiste = page.getByRole('navigation', { name: 'Seiten' });
      await expect(leiste).toBeHidden();

      const oeffnen = page.getByRole('button', { name: 'Seiten', exact: true });
      await oeffnen.click();
      await expect(leiste).toBeVisible();

      const polite = page.locator('[data-announcer="polite"]');
      await leiste
        .getByRole('group', { name: 'Seite 1' })
        .getByRole('button', { name: 'Nach unten' })
        .click();
      await expect(polite).toHaveText('Seite 1 verschoben, jetzt Seite 2 von 2.');

      // Die Leiste deckt den ganzen Bildschirm: Tab darf nicht zu Knöpfen dahinter wandern.
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Tab');
        // Nach dem letzten Halt geht der Fokus aus der Seite (wie bei einem Dialog), nie dahinter.
        // Was über der Leiste schwebt (Support-Knopf), ist sichtbar und darf erreichbar sein.
        const dahinter = await page.evaluate(() => {
          const el = document.activeElement;
          const rail = document.getElementById('pdfe-rail');
          if (!el || el === document.body || !rail || rail.contains(el)) return null;
          const r = el.getBoundingClientRect();
          const oben = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return oben && rail.contains(oben)
            ? `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent?.slice(0, 40) ?? ''}`
            : null;
        });
        expect(dahinter, `Tab ${i + 1} landet hinter der Seitenleiste`).toBeNull();
      }

      await page.keyboard.press('Escape');
      await expect(leiste).toBeHidden();
      await expect(oeffnen).toBeFocused();
    });
  });
});

/**
 * Ein zweiter Mensch im Text-Editor (#6270): Avatar in der Kopfzeile und Cursor
 * mit Namensschild im Text. Gemessen wurden vorher nur einzelne Sitzungen, in
 * denen beides nicht erscheint. Der Avatar trug nur den Anfangsbuchstaben, das
 * Namensschild stand mitten im Absatz und wurde mitgelesen.
 */
test('Dokument: Mitbearbeitende haben einen Namen, das Cursor-Schild stört den Text nicht', async ({
  page,
}) => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');
  const doc = new Y.Doc();
  const mit = await hocuspocusErsatz(page, doc);
  const dokument = OFFICE_EDITOREN.find((d) => d.document_subtype === 'blank');
  if (!dokument) throw new Error('Kein Text-Dokument in den Fixtures');
  await gotoAuthenticated(page, 'light', `/office/${dokument.id}`);
  const editor = page.getByRole('textbox', { name: 'Dokumentinhalt' });
  await expect(editor).toBeVisible({ timeout: 20_000 });
  await editor.click();
  await page.keyboard.type('Hallo Welt');
  await expect(async () => {
    expect(doc.getXmlFragment('document-store').toString()).toContain('Hallo Welt');
  }).toPass();

  const absatz = doc.getXmlFragment('document-store').get(0) as Y.XmlElement;
  const text = (absatz.get(0) as Y.XmlElement).get(0) as Y.XmlText;
  mit.person('Anna Beispiel', '#ff8800', {
    anchor: Y.createRelativePositionFromTypeIndex(text, 2),
    head: Y.createRelativePositionFromTypeIndex(text, 5),
  });

  await expect(page.locator('.bn-collaboration-cursor__label')).toHaveText('Anna Beispiel');
  await expect(page.getByRole('img', { name: 'Anna Beispiel' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Gerade im Dokument' })).toBeVisible();
  await expect(editor).toHaveAccessibleName('Dokumentinhalt');
  // Das Schild liegt im Text, ist aber für Screenreader versteckt.
  expect(await editor.ariaSnapshot()).not.toContain('Anna Beispiel');
  const { violations } = await wcagAxe(page).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

/**
 * WCAG 2.4.11 (Fokus nicht verdeckt): Tab durch eine Seite, und bei jedem
 * Stopp prüfen, ob etwas anderes als das Element selbst (oder seine Vorfahren
 * und Nachfahren) an dessen Mittelpunkt oben liegt. Dort liegen feste Leisten
 * (Kopfzeile, Chat-Eingabe, Support-Knopf), die ein beim Tab gescrolltes
 * Element zudecken können. Gezählt wird der Mittelpunkt: ein Stopp, der nur am
 * Rand berührt wird, ist nicht „verdeckt“ im Sinn des Kriteriums.
 */
async function verdeckteFokusStopps(
  page: Page,
  schritte: number
): Promise<{ stopp: string; verdeckt: string }[]> {
  const befunde: { stopp: string; verdeckt: string }[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < schritte; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(60);
    const befund = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      // Nur im Dev-Server: der Knopf der TanStack-Devtools.
      if (el.closest('.tsqd-parent-container, [aria-label^="Open Tanstack"]')) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const name = `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? ''}`;
      const oben = document.elementsFromPoint(x, y).find((e) => {
        const style = getComputedStyle(e);
        // Dev-Server: die TanStack-Devtools liegen unten rechts über allem.
        if (e.closest('.tsqd-parent-container, .tsqd-open-btn-container')) return false;
        return style.pointerEvents !== 'none' && style.visibility !== 'hidden';
      });
      if (!oben || oben === el || el.contains(oben) || oben.contains(el)) return null;
      return {
        stopp: name,
        verdeckt: `${oben.tagName} in ${oben.closest('button,a,[role],[class]')?.outerHTML.slice(0, 200)} || FOCUS ${el.outerHTML.slice(0, 200)}`,
      };
    });
    if (befund) befunde.push(befund);
  }
  return befunde;
}

test.describe('Barrierefreiheit: Fokus nicht verdeckt (2.4.11)', () => {
  test.skip(!BYPASS_AKTIV, 'VITE_E2E_AUTH_BYPASS ist nicht gesetzt.');

  const FORMATE = [
    { name: 'Desktop', viewport: { width: 1400, height: 900 } },
    { name: 'Handy', viewport: { width: 375, height: 812 } },
  ] as const;
  const TEXT_DOKUMENT = '/office/22222222-2222-4222-8222-222222222222';

  for (const format of FORMATE) {
    test.describe(format.name, () => {
      test.use({ viewport: format.viewport });

      for (const route of ['/chat', TEXT_DOKUMENT]) {
        test(`${route.startsWith('/office') ? 'Text-Editor' : route}: kein Tab-Stopp liegt unter einer festen Leiste`, async ({
          page,
        }) => {
          await hocuspocusErsatz(page, new Y.Doc());
          await gotoAuthenticated(page, 'light', route);
          if (route === TEXT_DOKUMENT) {
            await expect(EDITOR_BEREIT.blank!(page)).toBeVisible({ timeout: 20_000 });
          }
          expect(await verdeckteFokusStopps(page, 40)).toEqual([]);
        });
      }

      test('Einstellungen: kein Tab-Stopp liegt unter einer festen Leiste', async ({ page }) => {
        await gotoAuthenticated(page, 'light', '/start');
        await page.evaluate(() => {
          window.history.pushState({}, '', '/settings/allgemein');
          window.dispatchEvent(new PopStateEvent('popstate'));
        });
        await expect(page.locator('[role="dialog"]')).toBeVisible({ timeout: 15_000 });
        await page.waitForTimeout(1000);
        expect(await verdeckteFokusStopps(page, 40)).toEqual([]);
      });
    });
  }
});
