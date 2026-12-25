# Sites: Übersetzungen und Leichte Sprache

Freigegeben von Moritz am 25.12.2026 („Ganzer Plan plus arabische Schrift und gespiegeltes Layout“).

## Ziel

Ein One-Pager lässt sich mit einem Klick in weitere Sprachen übersetzen; Besucher*innen wechseln
im Header (Flagge plus Eigenname). Aus derselben Website entsteht auf Wunsch eine Textseite in
Leichter Sprache.

## Verhalten

- **Einstellungen → Sprachen**, nur für Website-Admins. Sprache wählen, übersetzen, sofort online.
- Sprachen: Englisch, Französisch, Spanisch, Italienisch, Polnisch, Rumänisch, Türkisch,
  Ukrainisch, Russisch, Arabisch. Dazu „Leichte Sprache“ (ohne Flagge).
- Adressen `/<name>/en` bzw. `anna.de/en`, Leichte Sprache unter `/<name>/leichte-sprache`.
- Umschalter: `<details>` mit Links, ohne JavaScript, auch auf dem Handy sichtbar.
- Deutsch bleiben: Impressum, Datenschutz, Blog, Name der Person, Parteiname.
- Hinweis „maschinell übersetzt“ mit Link zum Original, in der Zielsprache.
- Beim Veröffentlichen werden nur neue oder geänderte Texte nachübersetzt. Bis dahin steht dort der
  deutsche Text, nie eine veraltete Übersetzung.
- Eine Korrektur von Hand gilt, bis sich der deutsche Text ändert.
- Leichte Sprache geht erst nach Durchlesen und Freigabe online. Ändert sich die Website, erscheint
  der Hinweis „Neu erstellen?“; die veröffentlichte Fassung bleibt bis zur nächsten Freigabe stehen.
- Websites mit Unterseiten sind vorerst ausgenommen; bekommt eine Website später welche, ruhen die
  Sprachfassungen (keine Links, 404). App und Chat/MCP folgen später.

## Umsetzung

- Tabelle `site_language_versions`, eine Zeile je Website und Sprache. Übersetzungen als
  `translations` (jsonb): Schlüssel ist der Hash des deutschen Textes, Wert `{ text, manual }`.
  Leichte Sprache hat `draft_text` und `published_text` (Markdown).
- Gespeichert wird je Textfeld, bei Fließtext als Site-Markdown. Zu DeepL geht je Absatz ein
  XML-Schnipsel, in dem jeder Textlauf nummeriert ist; Fett, Links usw. kommen aus dem Original
  zurück, ein Linkziel kann sich also nicht ändern.
- Übersetzt wird der veröffentlichte Snapshot. Beim Ausliefern setzt der Server die Texte ein; die
  Längengrenzen des Snapshots gelten für Übersetzungen nicht.
- `snapshot.locale` bleibt das Land (Farben, Sonnenblume, Links). Die Ausgabesprache ist ein eigener
  Wert (`language`) und bestimmt `lang`, `dir`, feste Texte und Schrift.
- Kyrillisch setzt auch Überschriften in PT Sans, Rumänisch in Österreich ebenso (Gotham Narrow hat
  kein `ț`). Arabisch bekommt eine eigene, frei lizenzierte Schrift und `dir="rtl"`.
- Übersetzen und Leichte Sprache laufen im Hintergrund; der Stand steht in der Zeile. Hängt ein Lauf
  länger als 15 Minuten, gilt er als gescheitert und lässt sich neu starten.
- Kosten: wie jede Übersetzung über das Baum-Budget der Person, die übersetzt oder veröffentlicht.

## Verworfen

Eine Kopie der Website je Sprache (läuft auseinander), Übersetzen beim Seitenaufruf (Kosten durch
Fremde), Leichte Sprache als normale Unterseite (macht aus dem One-Pager eine mehrseitige Website).
