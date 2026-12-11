---
sidebar_custom_props:
  group: Hintergrund
sidebar_label: Barrierefreiheit
laender: [de, at]
sidebar_position: 6
title: Barrierefreiheit
description: 'Was im Grünerator mit Tastatur, Screenreader, Vergrößerung und auf dem Handy funktioniert, wo du auf Barrieren stößt und wie du sie umgehst. Stand: 10. Dezember 2026.'
---

# Barrierefreiheit

Diese Seite sagt dir, was im Grünerator mit Tastatur, Screenreader, Vergrößerung und auf dem Handy funktioniert, wo du auf Barrieren stößt und wie du sie umgehst. Sie nennt auch, was wir noch nicht geprüft haben. Wer auf eine Barriere stößt, die hier nicht steht, soll nicht rätseln müssen, ob es an ihm liegt.

**Stand: 10. Dezember 2026.**

## Kurz gesagt

Der Grünerator ist **teilweise barrierefrei**. Unser Ziel ist **WCAG 2.2, Stufe AA**, nach der europäischen Norm **EN 301 549**; sie deckt anders als WCAG allein auch die Mobil-App ab.

- **Tastatur:** Fast alles geht ohne Maus. Ausgenommen sind Freihand-Zeichnen und das freie Ziehen auf Zeichenflächen; dafür gibt es Ersatzwege.
- **Screenreader:** Bedienelemente haben vorlesbare Namen, Statusmeldungen werden angesagt. Mit NVDA, JAWS oder VoiceOver haben wir den Grünerator aber **noch nicht vollständig durchgespielt**.
- **Sehen und Vergrößern:** Texte und Bedienelemente erreichen in hellem und dunklem Modus die geforderten Kontraste. Bei 200 % Zoom und auf 320 Pixel schmalen Bildschirmen musst du nicht seitlich scrollen. Beides gilt für die Seiten, die wir automatisch prüfen.
- **Mobil-App:** Im iOS-Simulator geprüft, noch nicht auf einem echten Gerät.
- **Exporte:** PDFs aus Chat und Dokumenten sind für Screenreader aufbereitet, andere Exporte nur teilweise (siehe [Exporte](#exporte)).

## Was dich wo erwartet

### Überall im Web

- Jede Übersichts- und Werkzeugseite hat einen eigenen Titel, den ein Screenreader beim Seitenwechsel ansagt.
- Die Hauptnavigation ist auch eingeklappt mit Screenreader bedienbar.
- Der Fokus springt nicht ungefragt: Ein Eingabefeld bekommt ihn nur, wenn du es selbst öffnest. Das fokussierte Element wird von schwebenden Knöpfen nicht verdeckt.
- Der Fokusring ist in hellem und dunklem Modus deutlich sichtbar. Gedrückte Umschaltknöpfe, getrennte Verbindungen und aktive Filter erkennst du nicht nur an der Farbe.
- In Formularen sind Fehlermeldungen mit ihrem Feld verknüpft. Eigene Angaben (zum Beispiel Organisation und Adresse im Briefkopf) kann dein Browser automatisch ausfüllen.
- Kurze Meldungen wie „gespeichert“, „fehlgeschlagen“ oder „fertig“ werden angesagt.
- Kurze Einblendungen, die beim Darüberfahren oder Fokussieren erscheinen (zum Beispiel Werte auf Karten oder ein Datum in der Zeitleiste), schließt **Escape**. Du kannst mit der Maus auf sie fahren, ohne dass sie verschwinden.
- Karten im Monitor und auf der Parteitage-Seite zeigen ihre Werte auf Knopfdruck auch als Tabelle („Als Tabelle zeigen“).
- Der kurze Film auf der Startseite (Bereich „Studio“) läuft nicht, wenn du „Animationen reduzieren“ eingeschaltet hast. Sonst hältst du ihn mit dem Knopf daneben an.
- Die Hörprobe einer Vorlesestimme steht auch als Text neben dem Knopf.
- **Was du sonst ziehen müsstest, geht auch ohne Ziehen:** über Knöpfe, Menüs oder Zahlenfelder. Das gilt für Karten auf Boards, Folien, PDF-Seiten und Elemente im PDF-Editor, Balken der Zeitleiste (Gantt), Person, Sticker und Text im Profilbild- und Abzeichen-Editor, die Ecke des Support-Buttons und den Vorher-nachher-Regler auf der Startseite.

### Chat

- Ein Screenreader erfährt, wann eine Antwort beginnt, woran sie arbeitet und wann sie fertig ist, und welche Dateien angehängt wurden.
- Quellen in Antworten zeigen ihre Vorschau auch, wenn du sie per **Tab** ansteuerst; **Escape** schließt sie. „+2 weitere“ (oder wie viele es sind) öffnet die übrigen Quellen mit **Enter**, und der Fokus springt in die Liste.
- Tabellen in Antworten haben Spaltenköpfe, die bei jeder Zelle mitgelesen werden. Breite Tabellen lassen sich per Tastatur seitlich scrollen.
- Diagramme bieten ihre Werte zusätzlich als Tabelle an („Daten als Tabelle“). Reihen unterscheiden sich nicht nur durch die Farbe: Linien und Flächen haben ein eigenes Strichmuster, Balken ein eigenes Füllmuster (beides auch in der Legende), Kuchenstücke tragen ihren Namen direkt.
- Für Sharepics und Karussells erstellt „Alt-Text vorschlagen“ einen Alternativtext, im Karussell für jede Folie einzeln. Du prüfst und änderst ihn, „Übernehmen“ speichert ihn, und du kannst ihn zum Posten kopieren. Hat das Sharepic (oder die Folie) ein Hintergrundfoto, wird der Text auch dessen Bildbeschreibung im Editor und damit im PDF. Das gilt nur für das Bild, zu dem du den Text übernommen hast: Gibt es inzwischen eine neuere Version (etwa nach einer Änderung im Chat) oder ein anderes Foto, bleibt der Text nur im Chat.
- Widgets fremder Konnektoren zeigt der Chat in einem abgeschotteten Rahmen. Ihre Barrierefreiheit können wir nicht prüfen.
- Auf der Startseite eines Notebooks öffnet eine Frage an die KI die Antwort in einem neuen Tab, damit die Treffer stehen bleiben. Das steht unter dem Eingabefeld und wird mit Feld und Senden-Knopf angesagt.

### Dokumente, Tabellen und Präsentationen

- **Dokumente:** Die Schreibfläche hat einen Namen. Wer gerade mitschreibt, steht mit Namen unter „Gerade im Dokument“; die farbigen Cursor-Fähnchen im Text werden nicht mitgelesen.
- **Tabellen:** Im Zellraster sagt ein Screenreader Zelle und Inhalt an („B3, 42“), dazu Formel, Formatierung (fett, kursiv, unterstrichen, Prozent, Währung, Datum, Uhrzeit), Kommentare und den markierten Bereich („A1 bis C4 markiert“). **Escape** (außerhalb der Zellbearbeitung) oder **F6** führt aus dem Raster hinaus zum Feld für die Zellbezeichnung.
- **Präsentationen und PDF-Seiten:** Die Vorschau nennt Nummer und Titel jeder Folie. Verschieben, Drehen, Einfügen und Löschen von Folien und PDF-Seiten wird angesagt („Seite 1 verschoben, jetzt Seite 2 von 3.“), und der Fokus bleibt danach in der Seitenleiste.

### Boards und Whiteboards

- **Boards:** Karten haben einen Ziehgriff, der per Tastatur bedienbar ist, und die Menüpunkte „Nach oben“ und „Nach unten“; die neue Position wird angesagt. In der Zeitleiste (Gantt) setzt du Termin und Ende in der Karte, die Einträge der Liste daneben öffnest du mit Enter oder Leertaste.
- **Whiteboards:** Neben der Fläche steht eine Liste aller Elemente in Lesereihenfolge (oben links nach unten rechts). Dort setzt du Position und Größe per Zahlenfeld und verbindest Elemente über „Verbinden mit …“. Auf der Fläche verschieben die **Pfeiltasten** das gewählte Element (mit **Umschalt** zehnmal so weit), **Enter** bearbeitet seinen Text, **Entf** löscht es, **Escape** hebt die Auswahl auf. Mit einem Werkzeug wie „Haftnotiz“ legt **Enter** ein neues Element in die Mitte. Änderungen werden angesagt.
- **Freihand-Zeichnen** geht nur mit Maus, Finger oder Stift: Der Strich ist selbst die Bewegung. Das ist eine zulässige Ausnahme nach WCAG 2.1.1. Notizen, Formen, Text, Verbinder und Bereiche legst du ohne Zeichnen an.

### Sharepic- und Canvas-Editor

Der Editor zeichnet seine Fläche als Bild. Damit du ihn trotzdem ohne Maus und mit Screenreader nutzen kannst, gibt es zu allem Sichtbaren einen Weg über Listen, Felder und Tasten:

- **„Zu den Ebenen“:** Dieser Sprunglink ist per Tab erreichbar und öffnet die Ebenen-Liste mit allen Elementen der Seite, vorn zuerst; mit der Maus öffnet sie der Ebenen-Knopf links in der Zoom-Leiste. **Pfeiltasten**, **Pos1** und **Ende** wählen, **Leertaste** schaltet die Auswahl um, **Umschalt** erweitert sie. **Enter** oder **F2** bearbeitet den Text oder tauscht das Bild eines Rahmens; **Escape** beendet die Bearbeitung, und der Fokus kehrt zurück.
- **„Seitenelemente“:** Diese Liste schaltest du unter **Einstellungen → Allgemein → Bedienungshilfen** ein („Seitenelemente im Editor“), sie ist standardmäßig aus. Dann steht sie in der Seitenleiste (auch mit **Alt+Umschalt+E** von überall außerhalb eines Textfelds) und zeigt alle Elemente der Seite in Lesereihenfolge, also in der Reihenfolge, in der ein Screenreader sie im PDF vorliest: von oben nach unten, bei Spalten Spalte für Spalte. Zu jedem Element stehen Art, Text oder Bildbeschreibung, die ungefähre Lage („oben links“) und ob es Hintergrund oder gesperrt ist; einem Foto ohne Bildbeschreibung sagt die Liste das an. Auswahl, Pfeiltasten, **Enter**/**F2** und **Entf** funktionieren wie in der Ebenen-Liste.
- **Balken (zum Beispiel im Dreizeiler):** **Enter** öffnet die erste Zeile, **Tab** und **Umschalt+Tab** wechseln zwischen den Zeilen.
- **Verschieben, Drehen, Größe:** **Alt+Pfeiltaste** schiebt um 1, mit **Umschalt** um 10. Zahlenfelder und Knöpfe zum Drehen und Spiegeln ersetzen das Ziehen mit der Maus.
- **Foto zuschneiden:** Pfeiltasten verschieben und zoomen den Ausschnitt, **Enter** beendet.
- **Löschen, Rückgängig, Kopieren, Duplizieren, Alles auswählen** gehen über die üblichen Tastenkürzel und die Leiste; das Ergebnis wird angesagt („Gelöscht: …“).
- **Alternativtext** für das fertige Bild trägst du unter „Herunterladen und Teilen“ ein, in der Teilen-Leiste oben unter „Beschreibung“. Hat das Design mehrere Seiten, hat jede Seite ihr eigenes Feld („Bildbeschreibung (Alt-Text), Seite 2“), vorausgefüllt mit einem Vorschlag aus dem Text dieser Seite. In den Beitragstext beim Teilen gehen die Texte, wenn „Bildbeschreibung im Beitragstext mitschicken“ angehakt ist: beim Teilen aller Seiten und beim kopierten Beitragstext jeder mit seiner Seitennummer, beim Teilen einer Seite nur deren Text.
- **Bildbeschreibung für ein einzelnes Foto:** Ist ein eigenes Bild oder das Hintergrundfoto einer Vorlage ausgewählt, öffnet „Bildbeschreibung“ in der Leiste ein Feld dafür. Leer gelassen gilt das Foto als Schmuck. Der PDF- und der PowerPoint-Export nehmen die Beschreibung mit. Tauschst du das Foto aus, wird sie gelöscht, weil sie das neue Foto nicht beschreibt.
- **Diagramme** unterscheiden ihre Reihen nicht nur durch die Farbe: Linien und Flächen ab der zweiten Reihe haben ein Strichmuster, Balken ein Füllmuster, beides auch in der Legende; Kuchenstücke tragen ihren Namen direkt. Das gilt auf der Fläche und im PDF.
- Auf **schmalen Bildschirmen** (unter 900 Pixel) gelten dieselben Wege.

**Grenzen:** Ein Screenreader bekommt die Fläche als Kurzfassung („Seite 1: Text: …, Balken: …, Hintergrund“). Hast du unter „Beschreibung“ einen Alternativtext für die Seite eingetragen, liest er ihn als Beschreibung der Fläche mit; sonst erfährt er nichts über ihr Aussehen. Die Alternativtexte zum Teilen gelten nur, solange der Editor offen ist; nach dem Neuladen stehen wieder die Vorschläge da. In heruntergeladene Dateien (PNG, ZIP, PDF, PowerPoint) kommen sie nicht, dort steht nur die Bildbeschreibung der einzelnen Fotos. Feste Elemente einer Vorlage lassen sich nicht löschen; das wird angesagt.

### PDF-Editor

- Auf dem Handy öffnet der Knopf „Seiten“ die Seitenleiste. Solange sie den Bildschirm bedeckt, bleibt der Fokus darin; **Escape** schließt sie.
- „Zu Seite n“ setzt den Fokus auf die angesprungene Seite.
- Elemente und eigene Formularfelder setzt du per Zahlenfeld für Position und Größe, Seiten sortierst du mit „Nach oben“ und „Nach unten“.

### Video und Untertitel

- Im **Untertitel-Werkzeug** wechseln die **Pfeiltasten** das Segment, **Tab** führt aus der Liste hinaus. Das Video bekommt eine deutsche Untertitelspur aus dem Transkript, die du im Player einschalten kannst: im Werkzeug, nach dem Export eines Reels und auf geteilten Seiten.
- Videos, die **nicht** im Untertitel-Werkzeug entstanden sind, haben keine Untertitelspur, und wir erzeugen sie nicht automatisch beim Hochladen (die Transkription kostet pro Video). Stattdessen bietet die Detailansicht in der **Mediathek** und die **geteilte Seite** deines eigenen Videos die Schaltfläche **„Untertitel erzeugen“** an: Sie öffnet das Untertitel-Werkzeug (Simple Reel) mit diesem Video. Auf einer geteilten Seite sehen nur die Besitzer*innen des Videos die Schaltfläche; wer ein fremdes Video ansieht, bekommt einen Hinweis, dass keine Untertitelspur vorliegt. Die Schaltfläche haben wir in Komponententests (Sichtbarkeit mit und ohne Untertitelspur, Besitzer*in oder nicht, zugänglicher Name, axe) geprüft, nicht mit einem Screenreader und nicht auf dem Handy.
- Der **Gruenerator Video Editor** (`/studio/videoeditor`) ist eine eingebettete Anwendung eines externen Anbieters. Wir haben ihn nicht geprüft und können ihn nicht selbst verbessern. Barrierefrei bedienbar ist **Simple Reel** (`/studio/video`), das auch die Untertitelspur erzeugt.

### Mobil-App

- Alle Bedienelemente haben vorlesbare Namen. Symbole werden nicht als Sonderzeichen mitgelesen.
- Im Profilmenü und in den unteren Blättern (zum Beispiel Einstellungen und Anhänge) ist jeder Eintrag einzeln erreichbar. Der Profilknopf sagt die Zahl ungelesener Benachrichtigungen an.
- Bis etwa 200 % Systemschrift bricht keine Überschrift, Begrüßung oder Kachel mitten im Wort um. Bei der größten Systemschrift (etwa 310 %) bleiben Eingabefeld und Reiter vollständig, einzelne lange Wörter wie „Landesverbände“ brachen aber noch um. Überschriften im Marktplatz, auf der Startseite und in den Detailseiten verkleinern sich jetzt, wenn ein Wort nicht in die Zeile passt, statt mitten im Wort zu brechen (unter Android mit Silbentrennung); die Schrift wächst dabei weiter mit der Systemeinstellung mit. Das ist per Test abgesichert, aber noch nicht im Simulator nachgemessen.
- **Anmeldung und Begrüßung** lassen sich bei der größten Systemschrift scrollen: Logo, Überschrift, die Anmeldeknöpfe, der Hinweis zu Nutzungsbedingungen und Datenschutz und „Abbrechen“ bleiben vollständig erreichbar und überlappen nicht (im iOS-Simulator nachgemessen). Unter iOS brechen lange Wörter dort noch ohne Trennstrich mitten im Wort um (etwa „Nutzungsbedingungen“), weil iOS diese Texte nicht silbentrennt; unter Android ist Silbentrennung eingeschaltet, aber nicht auf einem Gerät geprüft.
- **Diagramme im Chat** unterscheiden ihre Reihen nicht nur durch die Farbe: Linien ab der zweiten Reihe haben ein Strichmuster, Balken ein Füllmuster, beides auch in der Legende; Kuchenstücke tragen Namen und Anteil direkt.
- Tastflächen sind mindestens 44 × 44 Punkt groß.
- Texte, Links und Platzhalter erreichen in hellem und dunklem Modus die geforderten Kontraste.

**Noch nicht geprüft:** wie VoiceOver und TalkBack auf einem echten Gerät vorlesen und in welcher Reihenfolge man durchwischt. Einige Überschriften stehen doppelt im Bedienbaum; ob VoiceOver sie doppelt vorliest, wissen wir nicht.

### Desktop-App

- Fenster und Menü sind die deines Betriebssystems.
- Der Startbildschirm erreicht die geforderten Kontraste, sagt „Wird geladen …“ an und hält seine Animation an, wenn du reduzierte Bewegung eingestellt hast.
- In der Tab-Leiste wechseln **Pfeil links/rechts**, **Pos1** und **Ende** zwischen den Tabs, **Enter** öffnet einen Tab, **Strg+Umschalt+Pfeil** verschiebt ihn. Mit der Maus verschiebst du Tabs auch über das Kontextmenü (Rechtsklick).

### Kandidat:innen-Seiten, Wrapped, E-Mails und diese Dokumentation

- **Kandidat:innen-Seiten (Sites)** erfüllen in allen Bausteinen und Farbvarianten die automatischen Prüfungen, für Deutschland und Österreich, auf breiten und schmalen Bildschirmen. Text auf Fotos liegt auf einem abgedunkelten Schleier.
- **Grünerator Wrapped** erfüllt die automatischen Prüfungen in hellem und dunklem Modus, am Desktop und auf dem Handy, bei 200 % Zoom. Die Folien laufen nicht von selbst weiter.
- **E-Mails des Grünerators** (Einladungen, Benachrichtigungen, Zusammenfassungen) erreichen die geforderten Kontraste. Die E-Mails der Anmeldung (Bestätigung, Passwort) verschickt der Anmeldedienst; sie haben wir nicht geprüft.
- **Diese Dokumentation** erfüllt auf allen Seiten die automatischen Prüfungen, hell und dunkel, breit und schmal. Breite Tabellen lassen sich per Tastatur seitlich scrollen.

## Exporte

| Export                                               | Was ein Screenreader bekommt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDF aus Chat, Dokumenten, Briefen, Explainables      | Getaggt: mit Struktur, Sprache und Titel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| PDF der Reisekostenabrechnung                        | Einfache Struktur: jede Seite ein Absatz, jeder Beleg eine Abbildung mit seinem Namen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| PDF aus dem PDF-Editor                               | Hast du nur ein Formular ausgefüllt und die Seiten nicht verändert (Drehen ist erlaubt), bleiben die Tags des Originals erhalten; die eingetragenen Werte selbst sind nicht getaggt. Sonst ist das PDF nicht getaggt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| PDF aus dem Canvas-Editor (Sharepics, Folien, Druck) | Getaggt, mit Sprache und Titel; Druck-PDFs haben nur dann einen Titel, wenn das Dokument einen Namen hat. Mit Titel ist das PDF als PDF/UA-1 gekennzeichnet. Die Tags stehen in Lesereihenfolge: von oben nach unten, bei Spalten Spalte für Spalte, eine Überschrift über den Spalten zuerst. Welche Reihenfolge das ergibt, zeigt im Editor die Liste „Seitenelemente“ (einzuschalten unter Einstellungen → Allgemein → Bedienungshilfen). Ein Foto mit Bildbeschreibung ist eine Abbildung mit diesem Alternativtext, ein Foto ohne gilt als Dekoration. Kann eine Schrift nicht geladen werden, steht der Text als Bild im PDF; sein Wortlaut steht dann als Ersatztext in den Tags, Programme, die nur den reinen Text auslesen, finden ihn aber nicht. Das gilt auch für Text in eingebetteten Grafiken (etwa Diagrammbeschriftungen) und für Elemente, die als ein Bild ins PDF kommen: Ihr Wortlaut steht als Ersatztext in den Tags. Text, der im PDF als Umriss gezeichnet wird, wird nur einmal vorgelesen. |
| PDF aus dem Whiteboard                               | Getaggt, mit Sprache und dem Namen des Whiteboards als Titel; die Texte von Haftnotizen, Bereichen, Verbindern und Textfeldern stehen als echter Text in Lesereihenfolge im PDF. Das gilt für Whiteboards, deren Texte in der Schrift des Grünerators stehen. Ältere Whiteboards, die noch Texte in der Standardschrift des Browsers haben, und alles, was sich nicht als Vektor-PDF schreiben lässt, kommen weiter als Bild ohne Tags ins PDF; ein Screenreader bekommt dann keinen Text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| PowerPoint einer Präsentation                        | Folientitel sind echte Titel, Bilder tragen ihren Alternativtext, das Logo ist benannt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| PowerPoint aus dem Canvas-Editor                     | Hintergründe und Formen sind als dekorativ markiert. Ein Text, der als Bild eingebettet ist (etwa mit Farbverlauf), trägt seinen Wortlaut als Bildbeschreibung. Ein Foto mit Bildbeschreibung im Editor (eigenes Bild oder Hintergrundfoto der Vorlage) trägt diese als Beschreibung, ein Foto ohne gilt als Dekoration. Andere Bilder (etwa Diagramme) bekommen den Text, den sie zeigen, sonst ihre Bildbeschreibung, und ohne beides bleiben sie unbeschriftet. Eingebaute Kuchendiagramme nennen an jedem Stück seinen Namen; eingebaute Linien- und Balkendiagramme unterscheiden ihre Reihen nur über Farbe und Legende, weil sich Strichmuster dort nur für das ganze Diagramm setzen lassen. Die Beschreibungen haben wir in PowerPoint für Mac geprüft, nicht mit einem Screenreader.                                                                                                                                                                                                                         |
| Word aus Dokumenten und Chat-Antworten               | Bilder tragen ihren Namen oder ihre Bildunterschrift als Alternativtext; Bilder ohne beides sind als dekorativ markiert.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Gegen den Standard **PDF/UA** prüfen wir PDFs automatisch mit veraPDF (PDF/UA-1), bei jeder Änderung an den Exportwegen: die PDFs aus Dokumenten, Formularen und Briefen (Beispiele mit Überschriften, Listen, Tabellen, Links und Sonderzeichen, in Deutschland und Österreich) sowie Sharepics, Folien und Druck-PDFs aus dem Canvas-Editor. Alle bestehen ohne Fehler. Das sind erzeugte Beispiel-PDFs, keine echten Nutzerdokumente; der Canvas-Export ist dabei mit der Schrift PT Sans geprüft, die Hausschriften sind es nur beim Dokument-Export, und nur, wenn der Zugang zu ihnen im Prüflauf verfügbar war. Nicht geprüft sind die anderen Exporte. Brauchst du für einen Text ein zugängliches PDF, ist der Export aus dem Dokument-Editor der beste Weg.

## Bekannte Barrieren

- **Seiten außerhalb unserer automatischen Prüfung** können einzelne Farbpaare unter dem geforderten Kontrast haben und ihren Hauptbereich nicht so kennzeichnen, dass ein Screenreader direkt dorthin springen kann.
- **Diagramme:** In Linien- und Balkendiagrammen der PowerPoint-Dateien aus dem Canvas-Editor unterscheiden sich die Reihen nur über Farbe und Legende (siehe [Exporte](#exporte)). Der Anteilsbalken in der Nachhaltigkeitsansicht unterscheidet seine Abschnitte nur über Farbe, die Anteile stehen im Text daneben.
- **Canvas-Fläche, Alternativtext je Seite, Freihand-Zeichnen, Video Editor, Mobil-App bei größter Schrift, einige Exporte:** siehe die Abschnitte oben.

## Einstellungen, die du selbst setzen kannst

Unter **Einstellungen → Allgemein**, im Abschnitt _Bedienungshilfen_:

| Einstellung                          | Wirkung                                     |
| ------------------------------------ | ------------------------------------------- |
| Animationen reduzieren               | Bewegung und Übergänge werden abgeschaltet. |
| Transparenz und Unschärfe reduzieren | Durchscheinende Flächen werden deckend.     |

Hellen und dunklen Modus stellst du ebenfalls unter **Einstellungen → Allgemein** ein; sonst folgt der Grünerator deinem System.

## Tastaturbedienung

Mit **Tab** wanderst du vorwärts durch die Bedienelemente, mit **Umschalt+Tab** zurück. **Enter** und **Leertaste** lösen aus, **Escape** schließt Dialoge. In Listen mit vielen gleichartigen Einträgen (Segmente, Ebenen, Folien) wechseln die **Pfeiltasten** innerhalb der Liste, und **Tab** führt hinaus. Die Tasten einzelner Werkzeuge stehen in deren Abschnitten oben.

## Screenreader

Wir haben die Oberfläche gegen das geprüft, was ein Screenreader von ihr bekommt, aber **noch keinen vollständigen Durchgang mit NVDA, JAWS oder VoiceOver gemacht**. Automatische Prüfungen finden erfahrungsgemäß nur 30 bis 40 Prozent der Barrieren; ob Ansagen verständlich sind und in sinnvoller Reihenfolge kommen, sehen sie nicht. Wir sagen deshalb ausdrücklich nicht zu, dass der Grünerator mit Screenreader gut bedienbar ist.

## Eine Barriere melden

Wenn dich etwas blockiert, auch wenn es hier schon steht:

📧 **[info@moritz-waechter.de](mailto:info@moritz-waechter.de)**

Hilfreich ist: welche Seite, was du tun wolltest und womit du arbeitest (Browser, Screenreader, Vergrößerung). Wir antworten innerhalb von **zwei Wochen**. Lässt sich eine Barriere nicht schnell beheben, sagen wir dir, wie du sie bis dahin umgehst.

## Wie wir geprüft haben

Es ist eine **Selbstbewertung**; ein Test durch eine unabhängige Prüfstelle (BITV-Test) hat nicht stattgefunden. Geprüft haben wir:

- **Automatisch bei jeder Änderung** (mit axe, gegen die gebaute Fassung, wie sie ausgeliefert wird): rund 30 Seiten der Web-Oberfläche und wichtige Zustände wie offene Menüs, Dialoge, Formularfehler, Uploads, der Chat während einer Antwort, alle Bereiche der Einstellungen und die Editoren mit Inhalt. Jeweils in hellem und dunklem Modus, bei 320 Pixel Breite, 200 % Zoom und vergrößerten Text- und Zeilenabständen.
- **Tastatur-Durchläufe im Browser** für den Canvas-Editor und das Erreichen fokussierter Elemente.
- **Automatische Tests** für Ansagen, Fokusführung und Bedienelemente der Editoren.
- **Die Mobil-App** im iOS-Simulator: was VoiceOver vorlesen würde, und die Darstellung bei etwa 200 % und 310 % Systemschrift.
- **Kandidat:innen-Seiten und diese Dokumentation** vollständig mit axe.
- **Exporte aus dem Canvas-Editor:** automatische Tests prüfen die Tags der PDFs und die Bildbeschreibungen der PowerPoint-Dateien; Beispiel-PDFs prüfen wir in der CI mit veraPDF, eine PowerPoint-Datei in PowerPoint für Mac geöffnet. Mit einem Screenreader haben wir die Exporte nicht gelesen.

Was eine automatische Prüfung nicht entscheiden kann, etwa Text auf Fotos, haben wir für den ungünstigsten Fall nachgerechnet.

## Rechtlicher Status dieser Seite

Diese Seite ist eine **freiwillige Selbstauskunft**, keine _Erklärung zur Barrierefreiheit_ im Rechtssinn. Nach unserer Einschätzung (Stand Dezember 2026, keine Rechtsberatung) fällt der Grünerator weder unter das deutsche Barrierefreiheitsstärkungsgesetz (BFSG) noch unter das österreichische Barrierefreiheitsgesetz (BaFG). Beide erfassen bei Websites und Apps nur „Dienstleistungen im elektronischen Geschäftsverkehr“, also Angebote, die auf den Abschluss eines Verbrauchervertrags zielen. Dagegen sprechen zwei Gründe, und jeder trägt für sich:

- **Kein Verbrauchervertrag im Sinn der Gesetze.** Der Grünerator ist kostenlos und steht nur Parteimitgliedern offen. Es gibt nichts zu kaufen, keine Werbung, und Daten nutzen wir nur, um den Dienst zu erbringen.
- **Ausnahme für Kleinstunternehmen.** Betrieben wird der Grünerator von der netzbegrünung, mit weniger als zehn Beschäftigten und weniger als zwei Millionen Euro Umsatz bzw. Bilanzsumme. Für Dienstleistungen sind solche Betreiber von beiden Gesetzen ausgenommen (§ 3 Abs. 3 BFSG, § 6 Abs. 1 BaFG).

Ändert sich eines davon, etwa durch bezahlte Funktionen, einen offenen Zugang für alle oder einen anderen Betreiber, prüfen wir die Frage neu. Unabhängig davon halten wir uns freiwillig an WCAG 2.2 AA.

Wir sagen das ausdrücklich, weil eine falsche Konformitätsaussage schlechter wäre als keine.
