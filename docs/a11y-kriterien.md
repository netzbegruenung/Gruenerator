# WCAG 2.2 A/AA — Kriterienmatrix des Grünerators

**Stand: 10. Dezember 2026.** Das ist eine **Selbsteinschätzung**, kein BITV-Test und kein Konformitätsnachweis. Sie hält fest, wofür es heute belegbare Nachweise gibt und wofür nicht. Gegenstück für die Öffentlichkeit: `documentation/docs/basics/barrierefreiheit.md` (dort steht auch, wie die Seite rechtlich einzuordnen ist).

## Kurzfassung

Alle 55 Erfolgskriterien der Stufen A und AA aus WCAG 2.2, je einmal für Web, Mobil-App und Exporte. 4.1.1 Parsing ist in WCAG 2.2 entfallen und wird nicht gezählt.

| Bereich | erfüllt | nicht erfüllt | unbekannt | nicht anwendbar | Bezugsgröße (alle − n. a.) | erfüllt in % | unbekannt in % |
|---|---|---|---|---|---|---|---|
| Web | 13 | 1 | 40 | 1 | 54 | **24 %** | 74 % |
| Mobil-App | 0 | 1 | 46 | 8 | 47 | **0 %** | 98 % |
| Exporte (PDF/PPTX/Word) | 0 | 4 | 10 | 41 | 14 | **0 %** | 71 % |

**Rechnung:** erfüllt ÷ (alle 55 − nicht anwendbar). „Unbekannt“ bleibt im Nenner.

**„Unbekannt“ heißt: nicht erfüllt im Sinn eines Nachweises.** Wer eine Konformität behaupten will, braucht für jedes Kriterium einen Beleg; bei „unbekannt“ gibt es keinen. Es ist keine mildere Form von „erfüllt“. Die Zahlen sagen deshalb vor allem: Wir haben für den Großteil der Kriterien keine Messung, nicht dass der Großteil verletzt wäre.

Lesehilfe:

- **Web** ist die eigene Oberfläche (`apps/web` samt `packages/*`). Teile Dritter (Video Editor, Konnektor-Widgets, Anmelde-Mails) stehen unten getrennt und sind nicht eingerechnet.
- **Mobil-App** ist die Expo-App. Dort gibt es **keinen einzigen automatischen Test, der ein Kriterium belegt** (Lint ausgenommen, der nur Namen und Rollen im Quelltext prüft) und keinen Lauf auf einem echten Gerät. Deshalb steht dort fast alles auf „unbekannt“; nur die 310-%-Schrift ist als Mangel belegt. Kein Hinweis darauf, dass es besser aussähe.
- **Exporte** fassen PDF, PPTX und Word zusammen. Eine Zelle ist „nicht erfüllt“, sobald **ein** Exportweg das Kriterium verfehlt; die Aufteilung steht im Abschnitt „Exporte im Einzelnen“.
- „Nicht anwendbar“ ist knapp gehalten und begründet (nichts live, Gesten- oder Tastenkriterien im PDF, Seitenmengen-Kriterien in einer App nach WCAG2ICT).

## Was die Nachweise tragen, und was nicht

| Nachweis | Was er belegt | Was er nicht belegt |
| --- | --- | --- |
| axe-Lane `apps/web/tests/e2e/a11y.spec.ts`, CI-Job „axe-core (WCAG 2.2 AA)“ (`.github/workflows/a11y.yml:92`, gegen das Produktions-Bundle seit #6403) | Regeln, die axe wirklich prüft: Kontrast (1.4.3), Namen/Rollen/Werte (4.1.2), Alternativtext **vorhanden** (1.1.1), Dokumenttitel und Sprache (2.4.2, 3.1.1), Zielgröße (2.5.8), Sprunglink (2.4.1), Reflow-Überlauf (1.4.10) | Alles, was Formulierung, Reihenfolge oder Verständlichkeit verlangt: 1.3.3, 2.4.6, 3.2.3, 3.2.4, 3.3.x-Wortlaut, Qualität von Alternativtexten, Nicht-Text-Kontrast (1.4.11) |
| ARIA-Snapshots `a11y-structure.spec.ts` | Gestalt des Accessibility-Trees von `/login`, `/apps`, `/suche` | Alle anderen Seiten |
| Lint `jsx-a11y` / `react-native-a11y` (`a11y.yml:59`, Regeln `packages/eslint-config/a11y.js`) | Namen, Rollen, Autofokus, `media-has-caption` im Quelltext | Laufzeitverhalten, Kontrast, Ansagen |
| Komponententests mit axe (vitest-dom) | ARIA-Verträge einzelner Komponenten | ganze Seiten |
| Selbstauskunft und gemergte PRs | Dass eine bekannte Barriere behoben wurde | Dass es keine weiteren gibt |

**Umfang der Lane heute:** Die Routenliste kommt aus `apps/web/src/config/routes.ts` (#6427): 80 Routen werden in hell und dunkel gemessen (`a11y.spec.ts:616`), 30 davon mit Fixture-Daten, 3 abgemeldet, 10 als Admin. Die übrigen 127 sind in `apps/web/tests/e2e/a11yRoutes.ts` mit Grund ausgenommen (106 Weiterleitungen, deren Ziel gemessen wird; 9 in einem anderen Block gemessen; 7 brauchen eine externe Ressource, darunter die 4 `/studio/canvas`-Routen; 4 intern; 1 ohne Oberfläche). Der Wächter `a11yRoutes.vitest.ts` wird rot, wenn eine Route weder gemessen noch ausgenommen ist. Dazu Überlagerungen, mehrere Zustände (Menü, Dialog, Toast, Formularfehler, Upload, Chat), die Nicht-gefunden-Seite, Board mit Karten, Office-Editoren, Canvas-Editor, Wrapped je Folie und Fokus-Verdeckung. **Seitenstruktur (Landmarks), Umbruch bei 320 px mit und ohne Textabstände und 200 % Zoom laufen seit #6430 über dieselben 80 Routen** (`a11y.spec.ts:767`, `:973`, `:1010`); der erste Lauf fand dabei drei verschachtelte `main` und neun Seiten, die bei 320 px seitlich rollten, alle im selben PR behoben. Die ARIA-Snapshots (`a11y-structure.spec.ts`) bleiben bewusst bei 3 Routen ohne Nutzerdaten, weil ein Snapshot über Listen aus der Datenbank bei jedem Datenwechsel rot würde. Eine zweite Lane (`apps/web/tests/e2e/sites.spec.ts`) misst die Kandidat:innen-Seiten. Bekannte Verstöße stehen je Route und Regel in `KNOWN_VIOLATIONS` (`a11y.spec.ts:196`) mit Issue. Nicht gemessen sind die Desktop-App und die ausgenommenen Routen.

**Nicht durchgeführt:** ein Durchlauf mit NVDA, JAWS, VoiceOver oder TalkBack und ein Gerätelauf der App. Die Aufgabe dafür (#6318) wurde vom Maintainer als „nicht als Issue verfolgt“ geschlossen; sie steht hier als Lücke, nicht als erledigt.

## Matrix

Zellwerte: **erfüllt**, **nicht erfüllt**, **nicht anwendbar**, **unbekannt**. Zahlen mit `#` sind Issues oder PRs in `netzbegruenung/Gruenerator`, `ggraphic#` gehört zu `Movm/ggraphic`.

| Kriterium | Stufe | Web | Mobil-App | Exporte | Nachweis |
|---|---|---|---|---|---|
| 1.1.1 Nicht-Textinhalt | A | unbekannt | unbekannt | nicht erfüllt | Web: axe prüft nur, ob ein Alternativtext da ist (image-alt, svg-img-alt u. a.; `a11y.spec.ts:624`), nicht ob er taugt. Die Canvas-Fläche ist `role="img"` mit der Kurzfassung als Namen; seit ggraphic#286 ist der eingetragene Alternativtext der Seite ihre Beschreibung (`aria-describedby`, Test `stageAltDescription.vitest.tsx`), ohne Eintrag bleibt es bei der Kurzfassung (#6415). Ob das genügt, misst keine Regel, deshalb unbekannt statt erfüllt. Alternativtext zum Teilen je Seite seit ggraphic#278 (RTL-Tastaturtest + axe in `ShareDropdown.vitest.tsx` und `GenericShareSection.altText.vitest.tsx`; Beitragstext trägt jede Seite mit Nummer), nur für die Sitzung, nicht in Downloads (#6416). Mobil: Lint `react-native-a11y` (`a11y.yml:59`), Namen im iOS-Simulator gelesen, kein Gerätelauf (#6318 ohne Nachverfolgung geschlossen). Exporte: ältere Whiteboard-PDFs (Texte in `sans-serif`) ohne Tags, PPTX-Bilder ohne Text und Beschreibung unbeschriftet (Grenze, #6418); Fotos mit Beschreibung sind Figure/descr (ggraphic#256, #272, #6407). |
| 1.2.1 Nur Audio / nur Video (aufgezeichnet) | A | erfüllt | unbekannt | nicht anwendbar | Web: Hörprobe der Vorlesestimme steht auch als Text (#6400, PR #6401); Podcast-Seite zeigt ihr Transkript (#6269); Voice zeigt den Quelltext neben dem Player. Stumme Videos (nur Video) nicht gesondert geprüft. Mobil: nicht geprüft. |
| 1.2.2 Untertitel (aufgezeichnet) | A | teilweise | unbekannt | nicht anwendbar | Web: Untertitelspur nur für Videos aus dem Untertitel-Werkzeug (#6269/PR #6319); alle anderen Videos haben keine, bis die Besitzer*in in der Mediathek-Detailansicht oder auf der geteilten Seite „Untertitel erzeugen“ klickt (öffnet Simple Reel `/studio/video` mit dem Video; keine automatische Transkription beim Upload, Kosten; Fremde sehen den Button nicht, API-Feld `isOwner`; RTL + axe, kein Screenreader-/Handy-Test; #6421). Mobil: gleiche Videos, App nicht geprüft. |
| 1.2.3 Audiodeskription oder Medienalternative (aufgezeichnet) | A | unbekannt | unbekannt | nicht anwendbar | Nirgends geprüft. Videos der Nutzer*innen (Reels) tragen Rede, Bildinhalt ist unbewertet. |
| 1.2.4 Untertitel (live) | AA | nicht anwendbar | nicht anwendbar | nicht anwendbar | Der Grünerator überträgt nichts live. |
| 1.2.5 Audiodeskription (aufgezeichnet) | AA | unbekannt | unbekannt | nicht anwendbar | Wie 1.2.3, nicht geprüft. |
| 1.3.1 Info und Beziehungen | A | unbekannt | unbekannt | nicht erfüllt | Web: axe prüft viele Struktur-Regeln (aria-*, label, th/td, list; `a11y.spec.ts:616`, 80 Routen), ARIA-Snapshots für 3 Routen (`a11y-structure.spec.ts:62`); Antworttabellen mit Spaltenköpfen (#6269). axe kann Semantik nur zum Teil beurteilen, eine Screenreader-Prüfung fehlt; Canvas-Fläche siehe #6415; Liste „Seitenelemente“ in Lesereihenfolge (ggraphic#280), getaggte PDFs in Lesereihenfolge statt Zeichenreihenfolge (ggraphic#276). Mobil: einige Überschriften doppelt im Bedienbaum (Selbstauskunft). Exporte: PDF aus PDF-Editor und Whiteboard ohne Tags (#6418). |
| 1.3.2 Sinnvolle Reihenfolge | A | unbekannt | unbekannt | unbekannt | Web: Lesereihenfolge nur über die ARIA-Snapshots (3 Routen) abgesichert, kein Screenreader-Durchlauf. Mobil: „Reihenfolge beim Durchtippen“ ungeprüft (Selbstauskunft). Exporte: Canvas-PDF schreibt die Tags seit ggraphic#276 in Lesereihenfolge (XY-Schnitt, `readingOrder.vitest.ts`, `writePdf.tagged.vitest.ts` rot gegen den alten Writer; #6417 geschlossen). Ungetaggte PDFs (PDF-Editor nach Änderungen, ältere Whiteboards) haben keine festgelegte Reihenfolge; kein Screenreader-Durchlauf. |
| 1.3.3 Sensorische Eigenschaften | A | unbekannt | unbekannt | unbekannt | Nicht prüfbar mit axe, keine manuelle Prüfung. KI-erzeugte Texte sind nicht daraufhin durchgesehen. |
| 1.3.4 Ausrichtung | AA | unbekannt | unbekannt | nicht anwendbar | Web: kein Test mit gedrehtem Gerät. Mobil: Hochformat ist gesperrt (`apps/mobile/app.json:5`); ob das „wesentlich“ ist, ist nicht bewertet. |
| 1.3.5 Zweck der Eingabe bestimmen | AA | unbekannt | unbekannt | nicht anwendbar | axe `autocomplete-valid` prüft nur vorhandene Werte, nicht ihr Fehlen. Selbstauskunft: Briefkopf-Felder lassen sich automatisch ausfüllen; sonst nicht durchgesehen. |
| 1.4.1 Benutzung von Farbe | A | unbekannt | unbekannt | unbekannt | Gedrückte Schalter, getrennte Verbindung (#6327, behoben) und aktive Filter tragen mehr als Farbe; Web: alle Diagramme in `apps/web`, `packages/ui` und `packages/sheets` durchgesehen, Inventar unter „1.4.1 Diagramminventar“ (Linien gestrichelt, Balken gemustert, Kuchen beschriftet, Parteitag-Herkunft mit Form und Muster). Mobil: `ChatChartCard.tsx` mit Strichmuster, Füllmuster und beschrifteten Kuchenstücken (#6473, `ChatChartCard.test.tsx`). Canvas-Editor und PDF: dieselben Hinweise (ggraphic#286, `chartSecondCue.vitest.tsx`). axe kann das nicht beurteilen, deshalb unbekannt. Exporte: eingebaute PPTX-Linien- und Balkendiagramme unterscheiden Reihen nur über Farbe und Legende (pptxgenjs setzt Striche je Diagramm), Kuchen nennen ihre Stücke. |
| 1.4.2 Audiosteuerung | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft. Kein Ton startet nach bisherigem Wissen von selbst, aber das ist nicht belegt. |
| 1.4.3 Kontrast (Minimum) | AA | erfüllt | unbekannt | unbekannt | Web: axe `color-contrast` auf 80 Routen in hell und dunkel (`a11y.spec.ts:616`), seit #6468 **ohne Ausnahmen** (`KNOWN_VIOLATIONS` und `KNOWN_VIOLATIONS_DARK` leer; #6424–#6426 über die Token-Rampe behoben, `/testsommer`-Knopf `#0778a6`), Überlagerungen (`a11y.spec.ts:532`), Zustände (`:1195`), Board (`:1370`), Office (`:1436`); CI `a11y.yml:92`; Sweep #6268. Umfang ist eine Stichprobe: Seiten außerhalb der Lane können Paare unter 4,5:1 haben (Selbstauskunft). E-Mails: `emailContrast.vitest.ts`. Mobil: nur Selbstauskunft (Simulator), kein Test im Repo. Exporte: nicht geprüft. |
| 1.4.4 Textgröße ändern | AA | unbekannt | nicht erfüllt | nicht anwendbar | Web: der 200-%-Zoom-Test (`a11y.spec.ts:1010`, 80 Routen) misst nur seitliches Überlaufen und sieht abgeschnittenen Text nicht (eigener Kommentar im Test); kein Beleg für 1.4.4. Mobil: bei der größten Systemschrift (etwa 310 %) brachen einzelne lange Wörter um (#6420); Überschriften nutzen jetzt `wholeWords` (`apps/mobile/components/common/wholeWords.ts`: Zeilenbudget plus `adjustsFontSizeToFit`, Android-Silbentrennung), Jest-Test bei fontScale 3,1 prüft die Props. Anmeldung und Begrüßung scrollen seit #6473 (Jest `largeTextScroll.test.tsx`; iOS-Simulator bei AX5 nachgemessen, nichts überlappt), iOS bricht lange Wörter dort aber weiter ohne Trennstrich mitten im Wort (#6451). Überschriften-Nachmessung im Simulator und Android stehen aus. |
| 1.4.5 Bilder von Text | AA | unbekannt | unbekannt | unbekannt | Sharepics und Folien sind gezeichneter Text; ob jeweils „wesentlich“, ist nicht bewertet. Schriftfehler im PDF-Export legen Text als Bild ab (Ersatztext in den Tags, ggraphic#259). |
| 1.4.10 Umbruch (Reflow) | AA | erfüllt | unbekannt | nicht anwendbar | Web: 80 Routen bei 320 px ohne seitliches Rollen, auch mit Textabständen (`a11y.spec.ts:973`), und bei 640 px (`:1010`). Stichprobe, Editor-Flächen mit Rolle ausgenommen. Mobil: nicht gemessen (Überschriften-Umbruch bei 310 %: siehe 1.4.4). |
| 1.4.11 Kontrast von Nicht-Text | AA | unbekannt | unbekannt | unbekannt | axe misst Nicht-Text-Kontrast nicht. Händischer Sweep in #6268 (hell/dunkel, Primärgrün), aber kein Regressionsschutz. |
| 1.4.12 Textabstand | AA | unbekannt | nicht anwendbar | nicht anwendbar | Web: der Test (`a11y.spec.ts:973`, Variante „mit Textabständen“, 80 Routen) setzt die Abstände und misst nur seitliches Überlaufen; Abschneiden oder Überlappen von Text bleibt unbeurteilt. |
| 1.4.13 Inhalt bei Hover oder Fokus | AA | erfüllt | nicht anwendbar | nicht anwendbar | Web: Quellenvorschau, Karten-Tooltips, Gantt-Blase schließen mit Escape und sind überfahrbar (#6397, #6398; PR #6401, Hook `useDismissibleHover`). Kein eigener Regressionstest über alle Hover-Inhalte; nach der Lückenprüfung vom 08.12.2026 gelten die vier bekannten Fälle als behoben. |
| 2.1.1 Tastatur | A | unbekannt | unbekannt | nicht anwendbar | Web: Teilnachweise: Canvas-Ebenen/Text/Löschen (`a11y.spec.ts:818`, #4953), Canvas „Seitenelemente“ mit Alt+Umschalt+E und Pfeiltasten (ggraphic#280, #6415), Sheets (`:1525`), PDF-Editor (`:1582`), Boards. Freihand-Zeichnen bewusst ausgenommen (Selbstauskunft, zulässig). Kein vollständiger Tastaturdurchlauf, kein Screenreader. Mobil: externe Tastatur nicht geprüft. |
| 2.1.2 Keine Tastaturfalle | A | unbekannt | unbekannt | nicht anwendbar | Web: `a11y.spec.ts:1582` (PDF-Editor, Tab ohne Falle), Sheets-Ausstieg (`:1525`), Untertitel-Werkzeug repariert (Selbstauskunft, Altstand). Keine Gesamtprüfung. |
| 2.1.4 Tastenkürzel (einzelne Zeichen) | A | unbekannt | nicht anwendbar | nicht anwendbar | Whiteboard und Editoren haben Einzeltasten-Kürzel; nicht daraufhin geprüft, ob sie abschaltbar sind. |
| 2.2.1 Zeitbegrenzung anpassbar | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft (Sitzungsablauf, selbst schließende Hinweise). |
| 2.2.2 Pausieren, beenden, ausblenden | A | erfüllt | unbekannt | nicht anwendbar | Web: Studio-Film hat Pause-Knopf und folgt „Animationen reduzieren“ (#6399, PR #6401); Wrapped-Folien laufen nicht von selbst weiter (Selbstauskunft); `prefers-reduced-motion` in `accessibility.css`. Mobil: Reduzierschalter wirkte zeitweise nicht (#4021, behoben); nicht geprüft. |
| 2.3.1 Grenzwert: dreimaliges Blitzen | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft. |
| 2.4.1 Bereiche umgehen | A | erfüllt | nicht anwendbar | nicht anwendbar | Web: Sprunglink standardmäßig an (`docs/barrierefreiheit-followup-audit.md`), axe `bypass` in der Routen-Lane (`a11y.spec.ts:616`, 80 Routen), Landmarks `landmark-one-main` (`a11y.spec.ts:767`, 80 Routen). Stichprobe. Mobil: nach WCAG2ICT nicht anwendbar. |
| 2.4.2 Seite mit Titel | A | erfüllt | unbekannt | nicht erfüllt | Web: axe `document-title` (`a11y.spec.ts:624`) prüft nur das Vorhandensein; Selbstauskunft: jede Übersichts- und Werkzeugseite hat einen eigenen Titel. Mobil: Bildschirmtitel nicht geprüft. Exporte: Druck-PDFs ohne Dokumentnamen haben keinen Titel; Whiteboard-PDF trägt seit ggraphic#279 den Board-Namen als `/Title` (Test `WhiteboardEditorExport.vitest.tsx`), ältere Boards mit Texten in `sans-serif` bleiben Bild-PDF ohne Titel (#6418). |
| 2.4.3 Fokus-Reihenfolge | A | unbekannt | unbekannt | nicht anwendbar | Web: Teilmessungen (`a11y.spec.ts:1582`, `:1753`), kein Gesamtdurchlauf. Mobil: Reihenfolge ungeprüft (Selbstauskunft). |
| 2.4.4 Linkzweck (im Kontext) | A | unbekannt | unbekannt | unbekannt | axe `link-name` prüft nur ein vorhandenes Linkziel-Label, nicht dessen Verständlichkeit. |
| 2.4.5 Mehrere Wege | AA | unbekannt | nicht anwendbar | nicht anwendbar | Web: Navigation, Suche (`/suche`), Verzeichnisse vorhanden; nicht bewertet. Mobil: nach WCAG2ICT nicht anwendbar. |
| 2.4.6 Überschriften und Beschriftungen | AA | unbekannt | unbekannt | unbekannt | axe kann nur Vorhandensein, nicht Aussagekraft prüfen. |
| 2.4.7 Fokus sichtbar | AA | unbekannt | unbekannt | nicht anwendbar | Web: Fokusring hängt an einem Modalitäts-Attribut am `html` (`docs/CLAUDE-a11y.md`); Selbstauskunft: deutlich in beiden Modi. Kein Test, der die Sichtbarkeit misst. Mobil: nicht geprüft. |
| 2.4.11 Fokus nicht verdeckt (Minimum) | AA | erfüllt | unbekannt | nicht anwendbar | Web: `a11y.spec.ts:1753`, 40 Tab-Stopps auf Chat, Text-Editor und Einstellungen, Desktop und Handy. Nur drei Flächen. Mobil: nicht geprüft. |
| 2.5.1 Zeigergesten | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft, welche Mehrfinger- oder Pfad-Gesten es gibt (Zoom auf Karten, Canvas). |
| 2.5.2 Zeigerabbruch | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft. |
| 2.5.3 Beschriftung im Namen | A | unbekannt | unbekannt | nicht anwendbar | axe `label-content-name-mismatch` ist eine experimentelle Regel (Befund #4720, behoben); ob sie in der Lane läuft, ist nicht belegt. |
| 2.5.4 Bewegungsaktivierung | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft. |
| 2.5.7 Ziehbewegungen | AA | erfüllt | unbekannt | nicht anwendbar | Web: Alternativen für Board-Karten, Folien, PDF-Seiten, Gantt, Profilbild-Editor, Support-Button (#6270, Selbstauskunft); Test `a11y.spec.ts:1612` (PDF-Seiten ohne Ziehen), Canvas Alt+Pfeile (`:818`). Freihand-Zeichnen ist ausgenommen. Mobil: nicht geprüft. |
| 2.5.8 Zielgröße (Minimum) | AA | erfüllt | unbekannt | nicht anwendbar | Web: axe `target-size` (Tag wcag22aa) in der Lane (`a11y.spec.ts:624`); der Support-Button verdeckt nichts (`a11y.spec.ts:1474`). Mobil: Selbstauskunft „mindestens 44 × 44 Punkt“, nur Kommentar in `Composer.tsx:903`, kein Test. |
| 3.1.1 Sprache der Seite | A | erfüllt | unbekannt | nicht erfüllt | Web: `<html lang="de">`, axe `html-has-lang`/`html-lang-valid` in der Lane; `jsx-a11y/html-has-lang` ist `error`. Mobil: nicht geprüft. Exporte: getaggte PDFs tragen die Sprache; Whiteboard-PDF seit ggraphic#279 mit `/Lang` aus der Locale (de-DE/de-AT), ältere Boards mit `sans-serif`-Texten bleiben Bild-PDF (#6418). |
| 3.1.2 Sprache von Teilen | AA | unbekannt | unbekannt | unbekannt | axe `valid-lang` prüft nur vorhandene Angaben; fremdsprachige Teile in KI-Texten nicht ausgezeichnet. |
| 3.2.1 Bei Fokus | A | unbekannt | unbekannt | nicht anwendbar | `jsx-a11y/no-autofocus` ist `error` (`packages/eslint-config/a11y.js:74`); nur der Autofokus ist abgedeckt, nicht andere Kontextwechsel. |
| 3.2.2 Bei Eingabe | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft. |
| 3.2.3 Konsistente Navigation | AA | unbekannt | nicht anwendbar | nicht anwendbar | Nicht geprüft. Mobil: nach WCAG2ICT nicht anwendbar. |
| 3.2.4 Konsistente Erkennung | AA | unbekannt | nicht anwendbar | nicht anwendbar | Nicht geprüft. Mobil: nach WCAG2ICT nicht anwendbar. |
| 3.2.6 Konsistente Hilfe | A | unbekannt | unbekannt | nicht anwendbar | Support-Knopf ist ein fester Bestandteil (`a11y.spec.ts:1474`), Konsistenz über Seiten nicht geprüft. |
| 3.3.1 Fehlererkennung | A | unbekannt | unbekannt | nicht anwendbar | Web: ein Formular mit Feldfehlern per axe (`a11y.spec.ts:1195`, Zustand „Formular mit Feldfehlern“); Selbstauskunft: Fehlermeldungen sind mit dem Feld verknüpft. Nur ein Formular gemessen. |
| 3.3.2 Beschriftungen oder Anweisungen | A | unbekannt | unbekannt | nicht anwendbar | Web: axe `label` (`a11y.spec.ts:624`) mit abgeschaltetem Platzhalter-als-Name (`a11y.spec.ts:84`, #5530); ob die Beschriftungen sichtbar und verständlich sind, prüft axe nicht. |
| 3.3.3 Fehlervorschlag | AA | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft; Wortlaut der Fehlertexte ist von axe nicht beurteilbar. |
| 3.3.4 Fehlervermeidung (rechtlich, finanziell, Daten) | AA | unbekannt | unbekannt | nicht anwendbar | Papierkorb macht Löschen für Nutzerinhalte rückgängig (`CLAUDE.md`), Reisekosten/Einreichungen nicht bewertet. |
| 3.3.7 Doppelte Eingabe | A | unbekannt | unbekannt | nicht anwendbar | Nicht geprüft. |
| 3.3.8 Barrierefreie Authentifizierung (Minimum) | AA | unbekannt | unbekannt | nicht anwendbar | Anmeldung läuft über Keycloak (OIDC), Verhalten von Passwortmanagern und Fremdfeldern nicht geprüft; Anmelde-Mails verschickt der Anmeldedienst (#6422). |
| 4.1.1 Parsing | A | entfallen | entfallen | entfallen | In WCAG 2.2 entfallen (obsolet); wird nicht gezählt. |
| 4.1.2 Name, Rolle, Wert | A | erfüllt | unbekannt | unbekannt | Web: axe-Regeln für Namen/Rollen/Werte auf 80 Routen (`a11y.spec.ts:616`), Überlagerungen (`:532`), Zustände (`:1195`), Board (`:1370`), Office-Editoren (`:1436`), Canvas (`:797`), „Seitenelemente“ als Listbox mit Auswahlzustand (ggraphic#280, #6415); Komponenten-axe in vitest-dom; Lint `jsx-a11y` als `error` (`a11y.yml:59`). Stichprobe, ohne Drittanbieter-Teile (#6422). Mobil: ca. 300 Bedienelemente benannt (Selbstauskunft), Lint `react-native-a11y` als `error`, aber kein Gerätelauf. Exporte: Formularfelder im bearbeiteten PDF nicht getaggt. |
| 4.1.3 Statusmeldungen | AA | erfüllt | unbekannt | nicht anwendbar | Web: zentraler Ansager (#6266); Canvas sagt „Gelöscht: …“ an (`a11y.spec.ts:864`), Sheets-Zellen (`:1525`), Chat-Zustände mit axe (`:1195`). Ob Screenreader die Ansagen tatsächlich vorlesen, ist nicht geprüft; axe prüft Live-Regionen nicht auf Wirkung. Mobil: nicht geprüft. |

## 1.4.1 Diagramminventar (Stand 10.12.2026)

Zweiter Bedeutungsträger neben der Farbe je Diagramm. „Tabelle“ = Werte zusätzlich als Datentabelle („Daten als Tabelle“); sie ersetzt das Muster nicht, senkt aber die Wirkung. Regressionstest für die geänderten Diagramme: `apps/web/src/components/utils/chartSecondCue.vitest.tsx`.

| Stelle | Diagrammart | Zweiter Bedeutungsträger |
| --- | --- | --- |
| `packages/ui/src/components/ChatChart.tsx` (`line`) | Linien | Strichmuster je Reihe (`seriesDash`), auch in der Legende; Tabelle |
| `ChatChart.tsx` (`bar`, gestapelt/Prozent) | Balken | ab Reihe 2 Füllmuster (Schraffur, Punkte, Kreuzraster; `seriesFill` in `chart.tsx`), Legende zeigt dasselbe Muster, Reihenfarbe als Rand; Tabelle |
| `ChatChart.tsx` (`area`) | Flächen | Strichmuster der Kontur je Reihe, Füllung gemustert; Tabelle |
| `ChatChart.tsx` (`pie`/`donut`) | Kuchen | Name und Prozent direkt an jeder Scheibe, Trennlinie zwischen Scheiben, Legende; Tabelle |
| `packages/ui/src/components/chart.tsx` | Legende/Helfer | zeichnet Muster-Swatch und Strichmuster in der Legende |
| `packages/sheets/src/components/SheetChartFloat.tsx` | Balken/Linien/Flächen/Kuchen | wie ChatChart (eigene Kopie der Muster, keine Abhängigkeit auf `packages/ui`); keine Tabelle |
| `apps/web/src/features/parteitage/stats/ListStrip.tsx` | gestapelte Balken (Herkunft) | Füllmuster je Herkunft, Legende mit Muster; zusätzlich `aria-label` mit allen Werten |
| `parteitage/stats/GroupCompare.tsx` (`DotPlot`) | Punktdiagramm | Form (Kreis/Raute) je Gruppe, Legende, Zahlen in der Tabelle daneben |
| `parteitage/stats/KreisMap.tsx` | Karte | eine Farbrampe (Reihenfolge), Rampe beschriftet, je Kreis `aria-label` mit Zahl; Legende mit Formen in `AreaLegend.tsx` |
| `parteitage/stats/TopicBars.tsx`, `FormulaBars.tsx` | Balkenlisten | eine Farbe, Beschriftung und Zahl je Zeile |
| `monitor/components/GreensChoropleth.tsx` | Karte | Rampe beschriftet, Schraffur für „Bündnis“, `aria-label` je Fläche |
| `monitor/components/TrendSparkline.tsx` | Sparkline | eine Reihe, dekorativ (`aria-hidden`), Wert steht im Text daneben |
| `admin/tabs/StatisticsTab.tsx` (`Bars`) | Balken | eine Reihe, `aria-hidden`; Werte in der Seite |
| `settings/components/UsageWorks.tsx` | Aktivitätskalender | eine Farbe in Stufen (Helligkeit), Zahl nur im Tooltip (`title`), Gesamtzahl im `aria-label`. Stufen unterscheiden sich nur in Helligkeit; nicht weiter geprüft |
| `settings/components/TreeBudgetSection.tsx` | Fortschrittsbalken | `role="progressbar"`, Zahl daneben |
| `monitor/components/transparenz/NachhaltigkeitView.tsx` (`ShareBar`) | Anteilsbalken | Segmente nicht beschriftet; `aria-label` und Fließtext nennen die Anteile. Schwach: Segmente nur über Farbe unterscheidbar |

| `apps/mobile/components/chat/ChatChartCard.tsx` (Mobil) | Linien/Balken/Kuchen | Strichmuster ab Reihe 2, Füllmuster (`react-native-svg` `Pattern`) für Balken ab Reihe 2, Legende mit demselben Muster, Kuchenstücke mit Name und Prozent (#6473, `ChatChartCard.test.tsx`) |
| Diagramm-Element im Canvas-Editor (ggraphic) | Linien/Flächen/Balken/Kuchen | Strichmuster, Füllmuster mit Schwarz/Weiß nach Kontrast, Legende mit Muster, Kuchenstücke beschriftet; gilt auch im PDF-Export (ggraphic#286) |
| PPTX-Export, eingebaute Diagramme (ggraphic) | Linien/Balken | nur Farbe und Legende (Grenze: pptxgenjs setzt Striche je Diagramm, nicht je Reihe) |
| PPTX-Export, eingebaute Diagramme (ggraphic) | Kuchen | Datenbeschriftung nennt die Kategorie (`showLabel`, ggraphic#286) |

## Bekannte Barrieren („nicht erfüllt“) und ihre Issues

| Barriere | Kriterium | Issue |
| --- | --- | --- |
| Whiteboard-PDF ohne Tags (seit ggraphic#279 nur noch ältere Boards mit `sans-serif`-Texten), PDF-Editor-PDF bei Änderungen ohne Tags, PPTX-Bilder ohne Text und Beschreibung unbeschriftet | 1.1.1, 1.3.1, 2.4.2, 3.1.1 (Exporte) | Grenze, #6418 geschlossen |
| Videos außerhalb des Untertitel-Werkzeugs ohne Untertitelspur, bis „Untertitel erzeugen“ geklickt wird (#6441) | 1.2.2 | Grenze, #6421 geschlossen |
| Mobil-App bei größter Systemschrift (etwa 310 %): unter iOS brechen lange Wörter ohne Trennstrich um | 1.4.4 | Grenze, #6420/#6451 geschlossen |

Als **unbekannt** (nicht als Mangel) geführt, mit eigenem Issue:

| Punkt | Kriterium | Issue |
| --- | --- | --- |
| Video Editor, Konnektor-Widgets, Anmelde-Mails: Dritte | alle | #6422 (geschlossen, bleibt unbekannt) |

Diagramme (1.4.1) sind seit #6473 und ggraphic#286 in allen Bereichen durchgesehen (Inventar oben); die Zellen bleiben „unbekannt“, weil keine Regel die Wirkung misst. Einzige bekannte Grenze: eingebaute PPTX-Linien- und Balkendiagramme.

## Exporte im Einzelnen

Nur die Kriterien, bei denen sich die Exportwege unterscheiden. Belegt ist jeweils nur, was die Selbstauskunft (Abschnitt „Exporte“) sagt; **kein Export wurde mit einem Screenreader geöffnet.** PDF/UA-1 läuft seit Dezember 2026 in der CI (Job „PDF/UA (veraPDF)“) für erzeugte Beispiel-PDFs: Dokument/Formular/Brief-Export (Server) und Canvas-Sharepic, -Folien, -Druck; alle ohne Fehler. Canvas mit PT Sans statt Hausschriften; keine echten Nutzerdokumente.

| Export | Tags / Struktur | Alternativtext | Sprache, Titel | Offene Lücke |
| --- | --- | --- | --- | --- |
| PDF aus Chat, Dokumenten, Briefen, Explainables | getaggt | unbekannt | ja | PDF/UA-1 in der CI (Beispiel-PDFs), ohne Fehler |
| PDF Reisekostenabrechnung | einfache Struktur | Belege mit Namen | unbekannt | — |
| PDF aus dem PDF-Editor | Tags des Originals bleiben nur, wenn nur ein Formular gefüllt (und gedreht) wurde; sonst keine | — | unbekannt | #6418 |
| PDF aus dem Canvas-Editor | getaggt in Lesereihenfolge (ggraphic#276), PDF/UA-1 gekennzeichnet (mit Titel) | Foto mit Beschreibung = Figure; ohne = Dekoration; Text als Bild mit Ersatztext | ja; Druck-PDF ohne Dokumentname ohne Titel | — |
| PDF aus dem Whiteboard | getaggt, Texte als echter Text (ggraphic#279); ältere Boards mit `sans-serif`-Texten nur als Bild | ältere Boards: keine | Name als Titel, Sprache aus der Locale; ältere Boards: keine | Grenze (#6418) |
| PPTX einer Präsentation | echte Folientitel | Bilder mit Alternativtext, Logo benannt | unbekannt | — |
| PPTX aus dem Canvas-Editor | Hintergründe und Formen als dekorativ | Foto mit Beschreibung = `descr`; Text-als-Bild trägt Wortlaut; Bilder ohne Text und Beschreibung unbeschriftet | unbekannt | Grenze (#6418); eingebaute Linien-/Balkendiagramme nur Farbe; nur in PowerPoint für Mac geprüft |
| Word aus Dokumenten und Chat | — | Name oder Bildunterschrift, sonst dekorativ (#6326 behoben) | unbekannt | Docs-Editor nimmt Alt nur aus der Bildunterschrift (Rest aus #6269) |

## Teile außerhalb unserer Kontrolle

Für **jedes** Kriterium: **unbekannt**, nicht „erfüllt“. Wir können sie weder messen noch selbst ändern; #6422 ist mit diesem Stand geschlossen.

| Teil | Warum außerhalb | Ausweg für Nutzer:innen |
| --- | --- | --- |
| Gruenerator Video Editor (`/studio/videoeditor`, iframe) | Eigene App aus privatem Repo mit proprietärem SDK | Simple Reel (`/studio/video`) |
| Widgets von Konnektoren im Chat | Abgeschotteter Rahmen, Inhalt vom Anbieter | — |
| E-Mails der Anmeldung (Bestätigung, Passwort) | Verschickt der Anmeldedienst | — |
| Anmeldeseite des Identitätsanbieters (Keycloak) | Eigene Oberfläche des IdP; unsere `/login`-Seite ist in der Lane, die Folgeseiten nicht | — |

## Die größten Unbekannt-Blöcke

1. **Mobil-App (46 von 47).** Kein Gerätelauf, keine Messung außer dem Simulator; alles, was die Selbstauskunft nennt (Namen, Kontrast, 44 pt), ist ohne Test im Repo.
2. **Alles, was ein Mensch mit Screenreader oder Tastatur durchgehen müsste:** 1.3.1/1.3.2 (Reihenfolge, Beziehungen), 2.1.1–2.1.4 (Tastatur), 2.4.3, 2.4.7, 3.2.x, 3.3.x.
3. **Inhaltliche Kriterien**, die axe nicht beurteilt: 1.3.3, 2.4.4, 2.4.6, 3.1.2, 3.3.3, 1.4.1, 1.4.11.
4. **Medien:** 1.2.3 und 1.2.5 (Audiodeskription) und 1.4.2.
5. **Gesten und Bewegung:** 2.5.1, 2.5.2, 2.5.4, 2.3.1.

## Pflege

- Phase 1B ist mit #6427 eingearbeitet. Seit #6468 (10.12.2026) läuft die Lane ohne Ausnahmen, 1.4.3 Web steht deshalb auf „erfüllt“. Ein Kriterium wird erst „erfüllt“, wenn eine Regel es wirklich prüft **und** die Route gemessen wird. Mit #6430 laufen auch Struktur, Umbruch, Textabstände und Zoom über alle 80 Routen; die ARIA-Snapshots bleiben absichtlich bei Routen ohne Nutzerdaten. Damit ist Phase 1 abgeschlossen.
- Wird ein Mangel behoben, gehört neben die Zelle der PR oder Test mit Zeile, nicht nur eine Notiz.
- Wird eine manuelle Prüfung gemacht (NVDA, VoiceOver, Gerät), Datum und Werkzeugversion in der Zeile eintragen und die Zelle erst dann umstellen.
- Diese Datei liegt unter `/docs/` (gitignored); Änderungen brauchen `git add -f`.
