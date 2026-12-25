---
sidebar_custom_props:
  group: Hintergrund
sidebar_label: Barrierefreiheit
laender: [de, at]
sidebar_position: 6
title: Barrierefreiheit
description: 'Was im Grünerator mit Tastatur, Screenreader, Vergrößerung und auf dem Handy funktioniert, wo du auf Barrieren stößt und wie du sie umgehst. Stand: 21. Dezember 2026.'
---

# Barrierefreiheit

Was im Grünerator mit Tastatur, Screenreader, Vergrößerung und auf dem Handy funktioniert, wo du auf Barrieren stößt und wie du sie umgehst.

**Stand: 21. Dezember 2026.**

## Kurz gesagt

Der Grünerator ist **teilweise barrierefrei**. Unser Ziel ist **WCAG 2.2, Stufe AA** nach der europäischen Norm **EN 301 549**.

- **Tastatur:** Fast alles geht ohne Maus. Was du sonst ziehen müsstest (Karten, Folien, Seiten, Elemente in Editoren), geht auch über Knöpfe, Menüs oder Zahlenfelder. Ausnahme: Freihand-Zeichnen.
- **Screenreader:** Bedienelemente haben vorlesbare Namen, Meldungen wie „gespeichert“ oder „fertig“ werden angesagt. Einen vollständigen Durchgang mit NVDA, JAWS oder VoiceOver haben wir **noch nicht** gemacht.
- **Sehen und Vergrößern:** Hell und dunkel erreichen die geforderten Kontraste. Bei 200 % Zoom und auf 320 Pixel schmalen Bildschirmen musst du nicht seitlich scrollen. Diagramme und Karten zeigen ihre Werte auf Knopfdruck auch als Tabelle.
- **Mobil-App:** Im iOS-Simulator geprüft, noch nicht auf einem echten Gerät.

## Einstellungen, die du selbst setzen kannst

Unter **Einstellungen → Allgemein → Bedienungshilfen**:

| Einstellung                          | Wirkung                                                                |
| ------------------------------------ | ---------------------------------------------------------------------- |
| Animationen reduzieren               | Bewegung und Übergänge werden abgeschaltet.                            |
| Transparenz und Unschärfe reduzieren | Durchscheinende Flächen werden deckend.                                |
| Seitenelemente im Editor             | Zeigt im Sharepic-Editor alle Elemente einer Seite in Lesereihenfolge. |

Hell oder dunkel stellst du ebenfalls dort ein; sonst folgt der Grünerator deinem System.

## Tastatur

**Tab** und **Umschalt+Tab** wandern durch die Bedienelemente, **Enter** und **Leertaste** lösen aus, **Escape** schließt Dialoge und Einblendungen. In Listen (Segmente, Ebenen, Folien) wechseln die **Pfeiltasten** innerhalb der Liste, **Tab** führt hinaus.

Für die Werkzeuge mit Zeichenfläche gilt zusätzlich:

- **Sharepic- und Canvas-Editor:** Der Sprunglink **„Zu den Ebenen“** öffnet eine Liste aller Elemente. **Enter** oder **F2** bearbeitet Text oder tauscht ein Bild, **Alt+Pfeiltaste** verschiebt (mit **Umschalt** zehnmal so weit), **Escape** beendet die Bearbeitung. Drehen, Größe und Zuschnitt gehen über Zahlenfelder und Knöpfe.
- **Whiteboards:** Neben der Fläche steht eine Liste aller Elemente, dort setzt du Position, Größe und Verbindungen per Feld. Auf der Fläche verschieben die **Pfeiltasten** das gewählte Element, **Enter** bearbeitet seinen Text, **Entf** löscht es.
- **Tabellen:** Ein Screenreader sagt Zelle und Inhalt an („B3, 42“). **F6** führt aus dem Raster hinaus.
- **Boards:** Karten verschiebst du über den Ziehgriff oder die Menüpunkte „Nach oben“ und „Nach unten“.
- **Chatbots auf Websites (Sites):** Der Knopf öffnet den Chat und setzt den Fokus ins Fragefeld. **Escape** schließt ihn und führt zurück zum Knopf. Ein Screenreader sagt an, dass eine Antwort geschrieben wird, und liest die fertige Antwort vor. Unter einer Antwort erklärt **„Einfacher erklären“** dasselbe noch einmal in einfacher Sprache.

## Bekannte Barrieren und Auswege

- **Zeichenflächen** (Sharepics, Whiteboards) bekommt ein Screenreader nur als Kurzfassung, nicht ihr Aussehen. Den Inhalt erreichst du über die Element-Listen oben.
- **Freihand-Zeichnen** geht nur mit Maus, Finger oder Stift. Notizen, Formen, Text und Verbinder legst du ohne Zeichnen an.
- Bei [Videos aus Auto-Untertitel](../guides/bilder-videos/video-untertiteln.mdx) kannst du in der Vorschau und auf der geteilten Seite eine Untertitelspur einschalten, wenn ein Transkript vorliegt. Die exportierte Videodatei zeigt die Untertitel fest im Bild. Für ein eigenes Video in der Mediathek wählst du im Kartenmenü **Untertiteln**.
- **Der Gruenerator Video Editor** kommt von einem externen Anbieter und ist nicht geprüft. Barrierefrei bedienbar ist **Simple Reel** (`/studio/video`).
- **Widgets fremder Konnektoren** im Chat können wir nicht prüfen.
- **Mobil-App:** Bei der größten Systemschrift brechen einzelne lange Wörter noch mitten im Wort um. Wie VoiceOver und TalkBack auf echten Geräten vorlesen, ist noch nicht geprüft.
- **Seiten außerhalb unserer automatischen Prüfung** können einzelne Farbpaare mit zu wenig Kontrast haben.

## Exporte

- **Am zugänglichsten:** PDFs aus Chat, Dokumenten, Briefen und Explainables. Sie sind getaggt, mit Struktur, Sprache und Titel, und bestehen die automatische Prüfung nach PDF/UA-1. Brauchst du ein zugängliches PDF, nimm diesen Weg.
- **PDFs aus dem Sharepic-Editor** sind ebenfalls getaggt und in Lesereihenfolge. Fotos lesen sich nur vor, wenn du ihnen im Editor eine **Bildbeschreibung** gibst, sonst gelten sie als Schmuck.
- **PowerPoint und Word** tragen Folientitel und Bildbeschreibungen. Linien- und Balkendiagramme in PowerPoint aus dem Sharepic-Editor unterscheiden ihre Reihen nur über die Farbe.
- **Eingeschränkt:** PDFs aus dem PDF-Editor sind nur getaggt, wenn du lediglich ein Formular ausgefüllt hast. Ältere Whiteboards kommen als Bild ohne Text ins PDF.

Den **Alternativtext zum Posten** eines Sharepics kannst du im Editor über **Teilen → Beschreibung** pro Seite eintragen. Unter **Tools → Alt-Texte** kannst du Beschreibungen vorschlagen lassen und kopieren. In der Seitenleiste im Chat gibt es dafür **Alt-Text vorschlagen**.

## Eine Barriere melden

Wenn dich etwas blockiert, auch wenn es hier schon steht:

📧 **[info@moritz-waechter.de](mailto:info@moritz-waechter.de)**

Hilfreich ist: welche Seite, was du tun wolltest und womit du arbeitest (Browser, Screenreader, Vergrößerung). Wir antworten innerhalb von **zwei Wochen**. Lässt sich eine Barriere nicht schnell beheben, sagen wir dir, wie du sie bis dahin umgehst.

## Wie wir geprüft haben

Es ist eine **Selbstbewertung**, kein Test durch eine unabhängige Prüfstelle. Bei jeder Änderung prüfen wir rund 30 Seiten und wichtige Zustände (Menüs, Dialoge, Formularfehler, Chat, Editoren) automatisch mit axe, hell und dunkel, bei 320 Pixel Breite und 200 % Zoom. Dazu kommen Tastatur-Durchläufe, Tests für Ansagen und Fokus, die Mobil-App im iOS-Simulator und die PDF-Exporte mit veraPDF. Automatische Prüfungen finden erfahrungsgemäß nur 30 bis 40 Prozent der Barrieren. Deshalb sagen wir nicht zu, dass der Grünerator mit Screenreader gut bedienbar ist.

## Rechtlicher Status

Diese Seite ist eine **freiwillige Selbstauskunft**, keine _Erklärung zur Barrierefreiheit_ im Rechtssinn. Nach unserer Einschätzung (keine Rechtsberatung) gilt weder das deutsche BFSG noch das österreichische BaFG: Der Grünerator ist kostenlos und nur für Parteimitglieder, es kommt also kein Verbrauchervertrag zustande, und der Betreiber netzbegrünung fällt unter die Ausnahme für Kleinstunternehmen (§ 3 Abs. 3 BFSG, § 6 Abs. 1 BaFG). Ändert sich das, prüfen wir neu. Unabhängig davon halten wir uns freiwillig an WCAG 2.2 AA.
