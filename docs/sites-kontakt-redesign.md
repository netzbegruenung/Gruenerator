# Sites – Kontakt mit Foto oder Farbfläche

Stand 15.12.2026 · Umsetzungsplan für Editor, Vorschau und veröffentlichte Seite

## Gestaltung

Der Kontaktblock bietet unter „Hintergrund“ zwei Möglichkeiten. Neue Blöcke starten wie bisher mit einer Farbfläche. Bestehende Blöcke behalten Bild, Ausschnitt und Farbwahl.

| Variante | Darstellung | Bedienung |
| --- | --- | --- |
| Bild | Flächendeckendes Foto mit gleichmäßig 60 % Schwarz. Titel, Beschriftungen und Links in deckendem Weiß. Kein grüner Filter, kein Verlauf. | „Bild auswählen“, danach „Bild wechseln“ und „Bildausschnitt“. Die Abdunklung ist fest. |
| Farbe | Eine deckende Fläche ohne Foto, Muster oder Overlay. Überschrift, Text, Links und Fokus folgen der gewählten Palette. | „Automatisch“ oder eine bestehende Farbe. In Deutschland Weiß, Creme, Dunkelgrün und Leuchtgrün, in Österreich Weiß, Hellgrün, Dunkelgrün und Grün. |

Die Forderung nach neutralem Schwarz betrifft die Fototönung. Markenfarben bleiben als Vollflächen und für kleine Akzente verfügbar. Das Bild ist dekorativ. Alle Informationen stehen im Text.

Die Überschrift und die Kontaktwege bleiben linksbündig. E-Mail und Telefon stehen untereinander, jeweils mit kleinem Label und größerem, unterstrichenem Link. Social Links folgen darunter. Auf schmalen Geräten brechen lange Adressen innerhalb der Textspalte um. Keine feste Blockhöhe. Fehlende Angaben erscheinen nur im Editor als klar lesbare Eingabehinweise.

## Befund im aktuellen Code

- [ContactSection.tsx](../packages/sites-design/src/site/sections/ContactSection.tsx) legt `site:bg-ground` über das Bild. [tokens.css](../packages/sites-design/src/styles/tokens.css) setzt für Fotos in DE 72 % `#00261a`, in AT 85 % `#1b6630`. Das erklärt den Farbstich. Die gemeinsamen Fotowerte werden auch außerhalb des Kontaktblocks verwendet.
- [grounds.ts](../packages/sites-design/src/model/grounds.ts) priorisiert ein vorhandenes `backgroundImageUrl` vor `background`. Ohne Bild greift die gewählte Farbe oder die automatische Abfolge benachbarter Blöcke.
- [BlockBackgroundField.tsx](../packages/sites/src/editor/canvas/BlockBackgroundField.tsx) blendet die Farbauswahl bei Fotos aus. [ContactSectionEditor.tsx](../packages/sites/src/components/editor/sections/ContactSectionEditor.tsx) verwaltet Upload und Fokuspunkt separat. Dadurch ist der Weg zurück zur Farbe schwer zu erkennen.
- [SitePreviewFrame.tsx](../packages/sites/src/preview/SitePreviewFrame.tsx) zeigt leere Inline-Felder mit 55 % Deckkraft. Das betrifft auch „Telefonnummer“ im Screenshot.

## Umsetzung in drei Schritten

1. **Foto lokal abdunkeln.** In `tokens.css` für `[data-block-type='contact'][data-ground='photo']` die Variable `--site-color-ground` auf `rgb(0 0 0 / 60%)` setzen. Die vorhandene Overlay-Ebene in `ContactSection` weiterverwenden. [base.css](../packages/sites-design/src/styles/base.css) lässt den Fotoblock selbst transparent. Nur die Ebene zwischen Bild und Inhalt trägt die Abdunklung. Beim Laden oder bei Bildfehlern eine neutrale dunkle Fläche hinter dem Bild sicherstellen. Das Vollbild-Porträt des Hero und die globalen Fotowerte unverändert lassen; das Hero-Bild-Banner bekommt dieselbe neutrale Abdunklung (siehe „Erweiterung: Hero-Bild“).
2. **Hintergrund an einer Stelle bedienen.** In [BlockForm.tsx](../packages/sites/src/editor/canvas/BlockForm.tsx) für Kontakt die Farbauswahl beim Bildfeld gruppieren und nur einmal rendern. „Bild“ öffnet bei leerer URL direkt die Bildauswahl. Abbruch oder Uploadfehler belässt die bisherige Darstellung. „Farbe“ entfernt die Bildzuordnung und den Fokuspunkt gemeinsam im Entwurf und zeigt die zuletzt gewählte Fläche oder „Automatisch“. Vor dem Wechsel deutlich machen, dass die Zuordnung entfällt. Rückgängig stellt Bild und Ausschnitt wieder her. Kein Löschen der Mediendatei. Beim Bildwechsel den alten Fokus zurücksetzen. Die Werkzeugleiste „Bild“ über [targets.ts](../packages/sites/src/editor/canvas/targets.ts) mit demselben Verhalten prüfen. Der Modus ergibt sich aus der URL. Kein neues Speicherfeld und keine Migration.
3. **Lesbarkeit im Editor absichern.** Für leere Inline-Felder im Kontaktblock die Platzhalter deckend in der jeweiligen Textfarbe ausgeben. Eingabehinweise über Wortlaut und Schriftstil kennzeichnen. Im öffentlichen Renderer weiterhin nur gültige Kontaktwege verlinken. Vorhandene Fokusumrandung, Link-Unterstreichung und zugängliche Namen der Social Links erhalten.

## Kontrastprüfung

Nach [WCAG 2.2 AA, 1.4.3](https://www.w3.org/TR/WCAG22/#contrast-minimum) gelten mindestens 4,5:1 für normalen und 3:1 für großen Text. Für alle Kontakttexte planen wir mindestens 4,5:1 ein. Für erforderliche grafische Hinweise und Zustände gelten [mindestens 3:1 nach 1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast).

Rechenprobe für die geplante Bildvariante bei normaler sRGB-Komposition. Ein komplett weißes Bild ergibt unter 60 % Schwarz maximal `#666666`. Dunklere Bildstellen erhöhen den Kontrast zu Weiß. Die Werte sind gerundet.

| Element | Farbpaar | Kontrast |
| --- | --- | ---: |
| Titel, Labels, Links und deckende Hinweise | Weiß auf #666666 | 5,74:1 |
| Bisheriger Hinweis mit 55 % Weiß auf dem neuen Hintergrund | ca. #bababa auf #666666 | 2,96:1 |
| Akzent und Fokusring DE | #beff60 auf #666666 | 4,83:1 |
| Akzent und Fokusring AT | #fcec00 auf #666666 | 4,69:1 |

Die Rechnung belegt den Farbkontrast dieser Kombinationen. Die Abnahme im Browser steht aus.

## Abnahme vor Veröffentlichung

- [ ] In `styles/tokens.vitest.ts` den tatsächlich wirksamen Kontakt-Selektor für beide Länder prüfen. Neutrales Schwarz, Deckkraft und Kontrast auf Weiß absichern. Für jede Vollfarbe Text, Links, Fokus und Social Icons gegen ihren tatsächlichen Hintergrund prüfen.
- [ ] In `site/siteBody.vitest.tsx` und `model/grounds.vitest.ts` bestehende Entwürfe mit Bild und gespeicherter Farbe, reine Farbe und Automatik prüfen. Nur die Bildvariante rendert Bild und Overlay. Das Vollbild-Porträt des Hero bleibt optisch gleich; Kontakt und Hero-Bild bekommen die neutrale Abdunklung.
- [ ] In `ContactSectionEditor.vitest.tsx` und `BlockBackgroundField.vitest.tsx` Wechsel, Abbruch, Bildtausch, Fokuspunkt, Rückgängig und erneutes Öffnen prüfen. Auswahl per Tastatur bedienen und zugänglichen Namen sowie aktiven Zustand mit axe und manueller Prüfung kontrollieren.
- [ ] In Editor, Vorschau und veröffentlichter Testseite für DE und AT ein weißes, ein kontrastreiches und ein fehlgeschlagenes Bild sowie alle Farbflächen prüfen. Tatsächliche Hintergrundpixel und berechnete Textfarben messen. Platzhalter, Hover und Tastaturfokus einschließen. Fokus bleibt sichtbar und unverdeckt.
- [ ] Bei 320 CSS-Pixeln Breite und 200 % Textvergrößerung lange E-Mail, internationale Nummer, ausschließlich Social Links und leeren Kontakt testen. Kein Abschneiden oder horizontales Scrollen. Öffentlich erscheinen weder leere Links noch Eingabehinweise.

## Erweiterung: Hero-Bild übernimmt dieselbe Behandlung

Das Hero-Bild (`heroImage`) bekommt dieselben Regeln wie der Kontaktblock:

- `[data-block-type='heroImage'][data-ground='photo']` abdunkelt neutral mit `rgb(0 0 0 / 60%)` (statt des grünen Scrims), inklusive dunkler Fallback-Fläche hinter dem Bild. Das Vollbild-Porträt des Profil-Blocks bleibt unverändert.
- Im Editor bedient eine gemeinsame Steuerung (`PhotoOrColorBackgroundField`) Bild oder Farbe an einer Stelle — wie beim Kontakt: Modus aus der URL, „Bild“ öffnet bei leerer URL direkt die Auswahl, „Farbe“ entfernt Zuordnung und Fokus nach Bestätigung gemeinsam (rückgängig machbar), Bildwechsel setzt den Fokus zurück.
- Leere Inline-Felder im Hero-Bild zeigen Platzhalter deckend und kursiv in der Textfarbe.
