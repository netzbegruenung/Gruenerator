---
sidebar_custom_props:
  group: Hintergrund
sidebar_label: Barrierefreiheit
laender: [de, at]
sidebar_position: 6
title: Barrierefreiheit
description: 'Wie barrierefrei der Grünerator heute ist, einschließlich der Stellen, an denen er es noch nicht ist. Stand: 8. Dezember 2026.'
---

# Barrierefreiheit

Diese Seite sagt, wie barrierefrei der Grünerator heute ist — einschließlich der Stellen, an denen er es **noch nicht** ist. Eine geschönte Liste hilft niemandem: Wer auf eine Barriere stößt, die hier nicht steht, verliert Zeit mit der Frage, ob es an ihm liegt.

**Stand: 8. Dezember 2026.**

## Was wir anstreben

Zielstandard ist **WCAG 2.2, Konformitätsstufe AA**, im Rahmen der europäischen Norm **EN 301 549**. Diese Norm haben wir gewählt, weil sie als einzige auch die Mobil-App abdeckt — WCAG allein gilt für Webseiten.

## Der aktuelle Stand: teilweise konform

Behoben und nachgemessen sind unter anderem:

- **Die eingeklappte Hauptnavigation.** Sie war mit Screenreader unbenutzbar — die Beschriftungen der Knöpfe waren nicht nur unsichtbar, sondern vollständig aus der Vorlesereihenfolge entfernt. Das war mit Abstand die schwerste Barriere.
- **Die Tastaturfalle im Untertitel-Werkzeug.** Die Tabulatortaste kam aus der Segmentliste nicht mehr heraus. Jetzt wechseln die Pfeiltasten das Segment, und Tab bleibt Tab.
- **Aufgabenkarten auf Boards** haben einen echten Ziehgriff, der per Tastatur bedienbar ist. Ziehen mit der Maus funktioniert weiter auf der ganzen Karte.
- **Weißer Text auf den Markenfarben** erreichte den geforderten Kontrast nicht. Das betraf den Marken-Button und alle Abzeichen in Eukalyptus-Grün.
- **Checkboxen, ausgeschaltete Schalter, Schieberegler und Eingabefelder** hoben sich mit 1,1:1 bis 3:1 kaum vom Hintergrund ab. Ihr Rahmen bzw. ihre Spur erreicht jetzt in beiden Farbmodi mindestens 3,7:1; Eingabefelder haben dafür einen grauen Rahmen bekommen.
- **Graue Textstufen** erreichen jetzt in hellem wie dunklem Modus die geforderten 4,5:1.
- **Die Initialen im Avatar** (sichtbar, solange kein Bild hinterlegt ist) standen weiß auf einem Grün mit 3,73:1. Sie erreichen jetzt 7,24:1.
- **Rund 300 Bedienelemente der Mobil-App** hatten keinen vorlesbaren Namen — mit Screenreader hörte man nur „Schaltfläche", ohne zu erfahren, welche. Alle haben jetzt einen.
- **Der Sharepic- und Canvas-Editor** ist ohne Maus bedienbar, siehe den eigenen Abschnitt weiter unten.
- **Seitentitel:** Die Übersichts- und Werkzeugseiten tragen einen eigenen Titel im Browser-Tab statt eines allgemeinen. Ein Screenreader sagt so beim Seitenwechsel an, wo du bist.
- **Kein ungefragter Fokussprung mehr:** Ein Eingabefeld bekommt den Fokus nur noch, wenn du es selbst geöffnet hast (Dialog, Suche, Bearbeiten), nicht beim Laden einer Seite.
- **Boards:** Die Menüknöpfe der Spalten und die Knöpfe „Spalte hinzufügen“ und „Ansicht hinzufügen“ haben einen vorlesbaren Namen.
- **Dokument- und Präsentations-Editor:** Die Schreibflächen haben einen vorlesbaren Namen, die Folienvorschau nennt Nummer und Titel der Folie, und graue Hinweise sowie der Knopf „Folie hinzufügen“ erreichen den geforderten Kontrast.
- **Folien- und PDF-Seitenleiste per Tastatur und Screenreader:** Verschieben, Drehen, Einfügen und Löschen einer Folie oder PDF-Seite wird angesagt („Seite 1 verschoben, jetzt Seite 2 von 3.“), beim Ziehen einer Folie auf Deutsch. Nach dem Löschen bleibt der Fokus in der Leiste statt auf den Seitenanfang zu fallen, und „Zu Seite n“ im PDF-Editor setzt den Fokus auf die angesprungene Seite, nicht nur die Bildlaufposition. Geprüft mit automatischen Tests, nicht mit einem echten Screenreader.
- **Gemerkte Vorlagen:** Das weiße Herz- und Merk-Symbol steht auf einem dunkleren Grün und erreicht 7,24:1.
- **Tabellen-Editor:** Aufklappknöpfe der Bedienleiste sind als Knöpfe ausgezeichnet, „Tabellenblatt hinzufügen“ und das Feld für die Zellbezeichnung haben einen vorlesbaren Namen, und alle Bedienziele sind mindestens 24 Pixel groß. Der Support-Button verdeckt dort Zoom und Blattmenü nicht mehr. Im Zellraster blieb der Tastaturfokus gefangen — Tab, Umschalt+Tab, Escape und F6 bewegten nur die Auswahl. Jetzt führen Escape (außerhalb der Zellbearbeitung) und F6 hinaus zum Feld für die Zellbezeichnung. Ein Screenreader hört beim Betreten das Raster samt Ausgang, bei jeder Bewegung Zelle und Inhalt („B3, 42“). Steht in einer Zelle eine Formel, wird sie mitgesagt („B3, 42, Formel =SUM(A1:A2)“), und beim Markieren mit Umschalt und Pfeiltaste der Bereich („A1 bis C4 markiert“). Auch Formatierung und Anmerkungen werden mitgesagt: fett, kursiv und unterstrichen, Zahlenformate wie „Format Prozent“, „Format Währung“ und „Format Datum“ sowie Kommentare und Notizen („Kommentar: …“). Geprüft mit automatischen Tests am echten Editor, nicht mit einem echten Screenreader.
- **Whiteboards ohne Maus:** Neben der Fläche steht eine Elementliste in Lesereihenfolge (oben links nach unten rechts, Verbinder mit ihren beiden Enden benannt), dazu Felder für Position und Größe des gewählten Elements und „Verbinden mit …“ für einen Verbinder zwischen zwei Elementen. Auf der Fläche verschieben die Pfeiltasten das gewählte Element (mit Umschalt zehnmal so weit), Enter bearbeitet seinen Text, Entf löscht es, Escape hebt die Auswahl auf, und mit einem Werkzeug wie „Haftnotiz“ legt Enter ein neues Element in die Mitte der Ansicht. Löschen, neue Elemente, Verschieben, Verbinden und die Auswahl werden angesagt. Geprüft mit automatischen Tests, nicht mit einem echten Screenreader. Freihand-Zeichnen bleibt an Maus, Finger oder Stift gebunden: Der Strich ist selbst der Weg der Bewegung, deshalb fällt es unter die Ausnahme von WCAG 2.1.1 für Eingaben, die vom Bewegungspfad abhängen. Alle anderen Elemente (Notizen, Formen, Text, Verbinder, Bereiche) lassen sich ohne Zeichnen anlegen und bearbeiten.
- **PDF-Editor auf dem Handy:** Unter 768 Pixel Breite öffnet der Knopf „Seiten“ die Seitenleiste als Überlagerung, Escape schließt sie und der Fokus kehrt zum Knopf zurück. Solange sie (oder die Seitenleiste rechts) den Bildschirm bedeckt, ist alles dahinter für Tastatur und Screenreader gesperrt, damit der Fokus nicht auf unsichtbare Knöpfe wandert. Vorher war die Leiste auf schmalen Bildschirmen nicht erreichbar.
- **Wer gerade mitschreibt:** Die Avatare der Mitbearbeitenden im Dokument-Editor tragen den Namen der Person, gruppiert als „Gerade im Dokument“; die farbigen Cursor-Fähnchen im Text werden nicht mehr mitgelesen.
- **Fokus nicht verdeckt:** Auf dem Handy lag der Diktierknopf des Dokument-Editors genau über dem Support-Button und verdeckte ihn ganz; jetzt reserviert er die Ecke, und der Support-Button rückt darüber (WCAG 2.4.11). Ein Browser-Test tabbt durch die Seiten und prüft bei jedem Halt, dass das fokussierte Element nicht vollständig verdeckt ist.
- **Vorher-nachher-Regler auf der Startseite:** Der Regler ist per Tastatur erreichbar (Pfeiltasten, Pos1, Ende), hat den Namen „Vorher-nachher-Regler“ und springt auch per Klick an die gewählte Stelle.
- **Umsortieren und Verschieben ohne Ziehen:** PDF-Seiten haben die Knöpfe „Nach oben“ und „Nach unten“, Elemente und selbst gesetzte Formularfelder im PDF-Editor Zahlenfelder für Position und Größe, Tabs der Desktop-App ein Kontextmenü zum Verschieben, Person, Sticker, Text und Emojis im Profilbild- und im Abzeichen-Editor Knöpfe zum Verschieben, Drehen und Vergrößern, Karten auf Boards die Menüpunkte „Nach oben“ und „Nach unten“ (die neue Position in der Spalte wird angesagt), Balken der Zeitleiste (Gantt) die Felder „Termin“ und „Ende“ in der Karte, deren Einträge in der Liste neben der Zeitleiste sich mit Enter und Leertaste öffnen, und die Ecke des Support-Buttons lässt sich im Feedback-Dialog wählen.
- **Eigene Angaben in Formularen** (zum Beispiel Organisation und Adresse im Briefkopf) sind so gekennzeichnet, dass Browser und Hilfsmittel sie automatisch ausfüllen können.
- **E-Mails des Grünerators** (Einladungen, Benachrichtigungen, Zusammenfassungen) setzten graue und bernsteinfarbene Hinweise mit nur 3,1:1 bis 4,4:1 auf ihren hellen Flächen. Alle Textfarben der Vorlagen erreichen jetzt mindestens 4,5:1, ein Test prüft jede neue Farbe.
- **Kandidat:innen-Seiten (Sites):** Alle Bausteine wurden in den drei Farbvarianten, für Deutschland und Österreich, bei 1280 und 320 Pixel Breite mit axe geprüft — ohne Verstoß. Text auf Fotos misst axe nicht; gerechnet gegen ein rein weißes Foto lagen die Aktionskacheln bei 2,1:1. Sie sind jetzt stärker abgedunkelt und erreichen 3,35:1 für ihre große Schrift, der Foto-Schleier im Kopfbereich 6,57:1 (Deutschland) bzw. 4,95:1 (Österreich).
- **Diese Dokumentation:** Alle 112 Seiten wurden in hellem und dunklem Modus, bei 1280 und 320 Pixel Breite mit axe geprüft. Graue Überschriften im Fuß, die Zeile „Gilt für“, abgeblendete Karten und ein Knopf im dunklen Modus lagen unter 4,5:1; ein Download-Link nannte für Screenreader einen anderen Text als sichtbar; breite Tabellen ließen sich auf dem Handy seitlich nur mit Finger oder Maus verschieben, nicht mit der Tastatur. Nach der Korrektur meldet axe auf allen Seiten keinen Verstoß.
- **Tabellen in Chat-Antworten** haben echte Spaltenköpfe, die ein Screenreader bei jeder Zelle mitliest. Breite Tabellen lassen sich per Tastatur seitlich scrollen.
- **Diagramme im Chat** bieten ihre Werte zusätzlich als Tabelle an („Daten als Tabelle“).
- **Im Untertitel-Werkzeug** hat das Video eine deutsche Untertitelspur aus dem Transkript, die du im Player einschalten kannst, ebenso nach dem Export eines Reels und auf den Seiten geteilter Videos und Medien, sofern das Video im Untertitel-Werkzeug entstanden ist. Ohne Transkript gibt es keine leere Spur; die geteilte Seite sagt dann, dass keine Untertitelspur vorliegt.
- **Alt-Text für Sharepics und Karussells im Chat:** „Alt-Text vorschlagen“ erstellt einen Vorschlag aus Bild und Text, im Karussell für jede Folie einzeln. Du prüfst und änderst ihn, erst „Übernehmen“ macht ihn zum Alt-Text, den du zum Posten kopieren kannst. Der übernommene Text wird mit dem Chat gespeichert, steht nach dem Neuladen wieder da und ist der Alternativtext des Bildes im Chat; eine Änderung am Bild verwirft ihn.
- **PDF-Exporte aus Chat, Dokumenten, Briefen und Explainables** sind getaggt: mit Strukturbaum, Sprache und Titel (gemessen an einer Beispieldatei mit pdf.js). Die Reisekostenabrechnung trägt eine einfache Struktur: jede Seite ist ein Absatz, jeder angehängte Beleg eine Abbildung mit seinem Namen als Alternativtext. Gegen PDF/UA geprüft (etwa mit veraPDF) ist keiner dieser Exporte.
- **PowerPoint-Export einer Präsentation:** Bilder tragen ihren Alternativtext, auch das große Bild einer Bildfolie.

## Was noch nicht erfüllt ist

- **Statusmeldungen sind automatisch geprüft, aber noch nicht mit einem echten Screenreader.** Ein Screenreader erfährt über eine zentrale Ansage, wann eine Chat-Antwort beginnt, woran sie arbeitet und wie sie endet, welche Dateien angehängt oder in die Mediathek hochgeladen wurden und welche Fehlermeldung zu welchem Formularfeld gehört. Auch alle anderen kurzlebigen Meldungen (gespeichert, fehlgeschlagen, fertig) laufen über diese eine Ansage; eigene Live-Regionen haben nur noch Lade-, Fehler- und Leerzustände, die stehen bleiben, solange sie gelten. Hinweis und Fehlermeldung eines Felds sind getrennt: das Feld ist bei einem Fehler als ungültig markiert und mit beiden Texten verknüpft. Ein Durchgang mit NVDA, JAWS oder VoiceOver steht noch aus.
- **Videos haben keine Untertitelspur.** Der Grünerator kann Untertitel erzeugen, verlangt sie aber bei eingebetteten Videos nicht.
- **Einzelne Farbpaare können weiter unter dem geforderten Wert liegen.** Seit dem 7. Dezember 2026 besteht jede Seite und jeder Zustand der automatischen Prüfung (hell und dunkel, einschließlich der Editoren für Dokumente, Tabellen und Präsentationen) ohne Kontrast-Ausnahme. Halbtransparente Schrift ist durchgesehen: graue, weiße und grüne Schrift mit weniger als 75 % Deckkraft ist durch volle Farbwerte oder die gedämpfte Schriftfarbe ersetzt, wo sie unter 4,5:1 fiel (etwa die Dauer auf Videokarten 3,2 → 4,7:1, der Untertitel auf Notebook-Kacheln 1,8 → 6,4:1, die Auswahl-Chips in Dokument und Tabelle im dunklen Modus 1,7 → 6,1:1); ein Wächter lässt sie nicht wieder herein. Schrift auf den selbst gewählten Farben der Board-Etiketten wählt jetzt Schwarz oder Weiß nach Kontrast (vorher Weiß bei bis zu 1,8:1). Rahmen von Eingabefeldern, Auswahlfeldern, Reitern und Seitenpunkten erreichen 3:1 gegen Weiß, Sand und den dunklen Grund (vorher ab 1,3:1). Das früher gemeldete Blau-auf-Blau-Paar im Bereich _Projekte_ ist nachgemessen und nicht gefunden (Übersicht mit fünf Projektfarben, hell und dunkel). Seit dem 8. Dezember 2026 hat das Titelfeld des Bild-Studios einen festen dunkelgrünen Grund statt eines durchscheinenden (Platzhalter vorher 2,3–3,6:1 auf dem hellen Teil des Farbverlaufs, jetzt über 4,5:1). Gedrückte Umschaltknöpfe tragen zusätzlich zur Hintergrundfarbe einen Innenrahmen; ein Wächter verlangt für jeden gedrückten Zustand ein Merkmal neben der Farbe. Der Fokusring wird nicht mehr halb durchsichtig gezeichnet (vorher 1,7–2,1:1, jetzt 3,3–5,6:1 gegen Weiß, Sand und die dunklen Flächen); ein Wächter lässt halbdurchsichtige Fokusringe nicht wieder herein. Der Punkt für eine getrennte Verbindung am schwebenden Knopf des Dokument-Editors zeigt ein Ausrufezeichen und steht im Namen des Knopfs, statt nur rot zu sein. Namen und Kürzel auf den Farben der Mitbearbeitenden (Avatare, Cursor auf Boards, „bearbeitet“-Hinweis, Chat im Dokument) sind schwarz oder weiß nach Kontrast, mindestens 4,5:1 (vorher Weiß bei 1,4–2,8:1). Offen sind Seiten außerhalb der automatischen Prüfung.
- **Farbe allein trägt in Liniendiagrammen keine Bedeutung mehr:** jede Reihe hat ein eigenes Strichmuster, auch in der Legende. Ein aktiver Filter in Galerien steht im Namen des Filterknopfs. Andere Diagrammarten und Vergleichsansichten sind darauf nicht durchgesehen.
- **Geteilte Videos, die nicht im Untertitel-Werkzeug entstanden sind, haben keine Untertitelspur.** Die Spur kommt aus dem gespeicherten Transkript des Projekts; wird das Projekt nach dem Teilen geändert, kann sie vom eingebrannten Text abweichen.
- **Nicht jeder Export ist barrierefrei.** Der PDF-Editor behält seit dem 8. Dezember 2026 die Tags eines getaggten Originals, wenn nur dessen Formular ausgefüllt wurde und die Seiten unverändert sind (gedreht ist erlaubt); die ausgefüllten Werte selbst stehen dann als flacher Seiteninhalt ohne Tag darin. Werden Seiten umsortiert, gelöscht oder eingefügt, wird Text, Zeichnung oder ein eigenes Feld aufgebracht oder etwas geschwärzt, exportiert er weiterhin ohne Tags. PDF-Exporte aus dem Canvas-Editor (Druck, Folien, Whiteboard) sind seit dem 8. Dezember 2026 getaggt: Text steht in der Reihenfolge, in der er gezeichnet wird, als Absätze in der Strukturhierarchie (bei mehreren Textfeldern auf einer Seite entspricht das nicht immer der Lesereihenfolge), Flächen, Bilder und Schnittmarken sind als Artefakt markiert, und das Dokument nennt seine Sprache (Zielgruppe des Dokuments, sonst die eigene) sowie, wenn vorhanden, seinen Titel. Bilder haben dort noch keinen Alternativtext, und PDF/UA-konform ist der Export nicht. Im PowerPoint-Export des Canvas-Editors sind als Bild gerenderte Hintergründe und Formen als dekorativ markiert, und kein Bild trägt mehr seinen Dateinamen als Beschreibung. Im PowerPoint-Export einer Präsentation sind Folientitel echte Titelplatzhalter, das Logo der Titelfolie heißt nach der Partei, und ein Bild ohne Alternativtext trägt nicht mehr seinen Dateinamen („preencoded.png“) als Beschreibung. Auf der Titelfolie stehen Titel und Untertitel gemeinsam im Titelplatzhalter. Im Word-Export des Dokument-Editors nimmt ein Bild seinen eigenen Alternativtext (den Bildnamen), sonst die Bildunterschrift; ein Bild ohne beides ist als dekorativ markiert statt pauschal „Bild“ zu heißen, auch im Word-Export von Chat-Antworten.
- **Der Gruenerator Video Editor** (`/studio/videoeditor`) ist eine eingebettete Anwendung eines externen Anbieters. Seine Bedienung (Zeitleiste, Vorschau, Tastatur) haben wir nicht geprüft und können sie nicht selbst verbessern; wir geben dafür keine Konformität an. Barrierefrei bedienbar ist der Weg über Simple Reel (`/studio/video`), der auch die Untertitelspur erzeugt.
- **Die Seitenstruktur ist uneinheitlich.** Nicht jede Seite kennzeichnet ihren Hauptbereich und ihre Navigationsleisten so, dass ein Screenreader direkt dorthin springen kann.
- **Das Zellraster im Tabellen-Editor ist nur automatisch geprüft.** Es sagt Zelle, Wert, Formel, Formatierung, Kommentare und markierten Bereich an; ein Durchgang mit NVDA, JAWS oder VoiceOver steht aus.
- **Die Mobil-App ist nur in Teilen geprüft, und nicht auf einem echten Gerät.** Am 7. und 8. Dezember 2026 haben wir im iOS-Simulator den Bedienbaum (die Daten, aus denen VoiceOver vorliest) von Anmeldung, Chat, Seitenleiste mit der Liste aller Chats, Arbeiten, Projekte, Marktplatz, Wissen, Vorlagen, Grüneratoren, Sticker-Creator, Profilmenü und Einstellungen ausgelesen und Chat und Wissen bei etwa 200 % Schriftgröße, Chat, Wissen und Marktplatz bei der größten Systemschrift (etwa 310 %) angesehen. Behoben: Symbole wurden als unlesbares Sonderzeichen in Knopfnamen mitgelesen oder standen als eigener Haltepunkt da (jetzt sind sie überall dekorativ); eine eigene Nachricht hieß „Nachricht bearbeiten“ statt ihres Textes (Bearbeiten ist jetzt eine Aktion); der Zurück-Knopf hieß nach dem internen Seitennamen („wissen“), jetzt „Zurück“; grüner Text und Links im dunklen Modus lagen bei 3,5–4,0:1 (jetzt 5,0–5,7:1); die Reiter „Chat“ und „Arbeiten“ werden bei sehr großer Schrift nicht mehr abgeschnitten. Das Profilmenü und jedes untere Blatt (etwa Einstellungen und Anhänge) waren für VoiceOver ein einziges Element: im Profilmenü war nur „Profilmenü schließen“ erreichbar, die Einstellungen klangen wie ein langer Satz aus allen Zeilen. Jetzt ist jeder Eintrag einzeln erreichbar, und der Profilknopf sagt die Zahl ungelesener Benachrichtigungen mit an. Bis 200 % bricht keine Überschrift, Begrüßung oder Kachel mehr mitten im Wort um (Karten und Kacheln stehen ab 150 % untereinander), der Platzhalter im Eingabefeld bleibt vollständig, und die Zahl am Profilknopf wird nicht mehr abgeschnitten. Die Reiter „Chat“ und „Arbeiten“ und der Zurück-Knopf im Grüneratoren-Editor haben jetzt mindestens 44 × 44 Punkt Tastfläche; die Knöpfe der Eingabeleiste erreichen das schon über ihren erweiterten Tastbereich (48–54 Punkt). Das Abdunkeln hinter der Seitenleiste heißt „Chatliste schließen“ statt englisch „Close drawer“, und der Platzhalter in Eingabefeldern erreicht 5,1:1 statt 4,3:1. Offen: bei der größten Systemschrift (über 300 %) brechen einzelne lange Wörter wie „Landesverbände“ weiter um; einige Überschriften stehen doppelt im Bedienbaum, ob VoiceOver sie doppelt vorliest, ist ungeprüft. Wie VoiceOver und TalkBack tatsächlich vorlesen und in welcher Reihenfolge man durchwischt, ist ungeprüft.
- **Grünerator Wrapped** ist in der automatischen Prüfung: beide Stories ohne Verstoß, hell und dunkel, bei 320 Pixel Breite und 200 % Zoom; jede Folie einzeln nur hell am Desktop. Die Folien laufen nicht von selbst weiter.
- **Der Sharepic- und Canvas-Editor zeigt seine Fläche nur als Bild.** Die Fläche ist gezeichnet; ein Screenreader bekommt den Inhalt über die Ebenen-Liste und die Kurzbeschreibung der Seite, nicht aus den Pixeln. Wie ein Motiv aussieht, Farben und Anordnung eingeschlossen, sagen sie nicht.
- **Alternativtexte gibt es im Editor für das fertige Bild, nicht je Seite.** Bei mehrseitigen Entwürfen gilt ein Text für das Ganze.
- **Der Startbildschirm der Desktop-App** ist am 8. Dezember 2026 gemessen (axe und Kontrast je Bildpunkt im 400 × 300 großen Fenster): Unterzeile, Ladehinweis und Versionsnummer lagen durch Transparenz bei 4,1, 3,1 und 2,5:1 auf dem Farbverlauf, jetzt bei 5,0–5,4:1. Das Logo hat einen Namen, „Wird geladen …“ ist eine Statusmeldung, und bei reduzierter Bewegung stehen die Animationen still. Fenster und Menü der Desktop-App sind die des Betriebssystems.
- **Nicht gemessen wurden bisher:** die Mobil-App mit VoiceOver auf einem Gerät und mit TalkBack, die einzelnen Wrapped-Folien im dunklen Modus und auf dem Handy, und die E-Mails der Anmeldung (Bestätigung, Passwort), die der Anmeldedienst und nicht der Grünerator verschickt. Eigene MCP-Widgets baut der Grünerator nicht; Widgets fremder Konnektoren zeigt der Chat in einem abgeschotteten Rahmen und kann sie nicht prüfen.

## Einstellungen, die du selbst setzen kannst

Unter **Einstellungen → Allgemein**, im Abschnitt _Bedienungshilfen_:

| Einstellung                          | Wirkung                                     |
| ------------------------------------ | ------------------------------------------- |
| Animationen reduzieren               | Bewegung und Übergänge werden abgeschaltet. |
| Transparenz und Unschärfe reduzieren | Durchscheinende Flächen werden deckend.     |

Hellen und dunklen Modus stellst du unter **Einstellungen → Allgemein** ein; der Grünerator folgt sonst der Einstellung deines Systems.

## Tastaturbedienung

Der Grünerator ist weitgehend mit der Tastatur bedienbar, aber nicht überall: Die Fläche des Sharepic- und Canvas-Editors ist ein gezeichnetes Bild, und freies Positionieren mit der Maus hat dort nur Ersatzwege (siehe unten). Mit **Tab** wanderst du vorwärts durch die Bedienelemente, mit **Umschalt+Tab** zurück, **Enter** und **Leertaste** lösen aus, **Escape** schließt Dialoge.

In Listen mit vielen gleichartigen Einträgen — etwa den Segmenten im Untertitel-Werkzeug — wechseln die **Pfeiltasten** innerhalb der Liste; Tab führt aus der Liste heraus.

In der Tab-Leiste der Desktop-App wechseln **Pfeil links/rechts**, **Pos1** und **Ende** zwischen den offenen Tabs, **Enter** öffnet den Tab, **Strg+Umschalt+Pfeil** verschiebt ihn. Mit der Maus geht das Verschieben auch ohne Ziehen, über das Kontextmenü des Tabs (Rechtsklick). Geprüft ist das bisher im automatischen Test, noch nicht in der Desktop-App selbst.

## Sharepic- und Canvas-Editor

Der Editor zeichnet seine Fläche auf eine Leinwand. Damit er trotzdem ohne Maus und mit Screenreader nutzbar ist, gibt es zu allem Sichtbaren einen Zwilling im Bedienbaum.

**Was per Tastatur geht:**

- **Sprunglink „Zu den Ebenen":** Er ist per Tab erreichbar (nach der Chatliste und dem Feedback-Knopf) und öffnet die Ebenen-Liste.
- **Ebenen-Liste:** Sie führt alle Elemente der Seite, vorn zuerst. Pfeiltasten, Pos1 und Ende wählen, Leertaste schaltet die Auswahl um, Umschalt erweitert sie. **Enter** oder **F2** bearbeitet den Text beziehungsweise tauscht das Bild eines Rahmens.
- **Textbearbeitung:** Der Texteditor trägt einen Namen, **Escape** schließt ihn, und der Fokus kehrt an die Stelle zurück, an der die Bearbeitung begann.
- **Balken (zum Beispiel im Dreizeiler):** **Enter** oder **F2** auf dem Eintrag öffnet die erste Zeile („Zeile 1 bearbeiten"), **Tab** springt zur nächsten Zeile, **Umschalt+Tab** zur vorigen; hinter der letzten Zeile geht der Fokus an den Eintrag zurück. Störer und Badges öffnen ihren Text genauso.
- **Verschieben:** **Alt+Pfeiltaste** schiebt das ausgewählte Element um 1 Einheit, mit zusätzlich Umschalt um 10. Zahlenfelder für Position und Größe sowie Knöpfe zum Drehen und Spiegeln in der Kontextleiste ersetzen das freie Ziehen mit der Maus.
- **Foto zuschneiden:** Ausschnitt mit den Pfeiltasten verschieben und zoomen, Enter beendet.
- **Löschen, Rückgängig, Kopieren, Duplizieren, Alles auswählen** laufen über die üblichen Tastenkürzel und über die Leiste. Ist eine Aktion ohne sichtbare Rückmeldung geschehen, sagt eine Statusmeldung sie an („Gelöscht: …", „Rückgängig gemacht").
- **Alternativtext** für das fertige Bild lässt sich im Bereich Herunterladen und Teilen und im Teilen-Menü der Kopfleiste eintragen und kopieren. In den Beitragstext beim Teilen geht er nur, wenn „Bildbeschreibung im Beitragstext mitschicken“ angehakt ist.
- **Mobil (unter 900 px)** hat dieselben Wege: die Bereichsleiste ist eine benannte Navigation („Editor-Bereiche“), die Auswahl-Leiste und die Leiste am Objekt sind benannte Werkzeugleisten.

**Bekannte Grenzen:**

- Die gezeichnete Fläche beschreibt sich nur mit einer Kurzfassung („Seite 1: Text: …, Balken: …, Hintergrund"), nicht mit ihrem Aussehen.
- Freies Ziehen, Drehen und Skalieren mit der Maus hat Ersatzwege (Alt+Pfeiltasten, Zahlenfelder, Dreh- und Spiegelknöpfe), aber keine gleichwertig flüssige Tastaturgeste.
- Feste Elemente einer Vorlage (zum Beispiel der Balken im Dreizeiler) lassen sich nicht löschen; Entf sagt dann an, dass sie zur Vorlage gehören.
- Alternativtext je Seite gibt es noch nicht.
- Ein Durchlauf mit Screenreadern (NVDA, VoiceOver, TalkBack) steht aus; geprüft sind Bedienbaum, Tastaturwege und axe-Regeln.

## Screenreader

Wir haben die Oberfläche gegen ihren berechneten Accessibility-Tree geprüft, aber **noch keinen vollständigen Durchlauf mit NVDA, JAWS oder VoiceOver gemacht**. Automatische Prüfwerkzeuge finden erfahrungsgemäß nur 30 bis 40 Prozent der Barrieren; alles, was von Formulierung, Reihenfolge und Verständlichkeit abhängt, sehen sie nicht. Wir sagen deshalb ausdrücklich nicht zu, dass der Grünerator mit Screenreader gut bedienbar ist.

## Eine Barriere melden

Wenn dir etwas begegnet, das dich blockiert — auch wenn es hier schon steht:

📧 **[info@moritz-waechter.de](mailto:info@moritz-waechter.de)**

Hilfreich ist: welche Seite, was du tun wolltest, und womit du arbeitest (Browser, Screenreader, Vergrößerung). Wir antworten innerhalb von **zwei Wochen**. Wenn eine Barriere nicht schnell zu beheben ist, sagen wir, wie wir sie umgehen können, solange sie besteht.

## Wie geprüft wurde

**Selbstbewertung**, kein externer Test. Konkret:

- **axe-core** über 28 Routen der Web-Oberfläche, jede in hellem **und** dunklem Modus: die Einstiegsseiten der Hauptbereiche und seit Dezember 2026 auch Papierkorb, Briefing, ein Notebook, ein Explainable (eigene Ansicht und öffentlicher Link), ein Podcast, eine geteilte Datei, die Nicht-gefunden-Seite, die Rechtstexte, Support, Zeichenzähler, wiederkehrende Aufgaben und die Übersicht der Grüneratoren. Derselbe Lauf prüft, dass jede Seite genau einen Hauptbereich und eindeutig benannte Navigationsbereiche hat.
- **Zustände statt nur Ladebilder** (seit Dezember 2026): ein offenes Menü, ein Bestätigungsdialog, ein Hinweis nach dem Löschen, ein Formular mit Feldfehlern, ein laufender und ein fertiger Upload, der Chat während und nach einer Antwort sowie alle sechzehn Bereiche der Einstellungen — ebenfalls hell und dunkel.
- **Umbruch bei 320 px Breite** (WCAG 1.4.10) und **vergrößerte Text-, Zeilen- und Absatzabstände** (WCAG 1.4.12) über alle geprüften Routen: keine Seite darf dabei seitlich rollen.
- **200 % Zoom** (WCAG 1.4.4) über dieselben Routen, gemessen als Browser-Zoom (640 × 360 Pixel): auch dort rollt keine Seite seitlich. Text, der in einem Feld fester Höhe abgeschnitten wird, erkennt diese Messung nicht.
- **Editoren und Boards mit Inhalt** (seit Dezember 2026): Dokument-, Tabellen- und Präsentations-Editor sowie ein Board mit Karten, hell und dunkel. Der Prüflauf liefert ihnen ein Dokument über einen nachgebildeten Collab-Server, sonst stünden sie auf „Verbinde mit Server …“.
- **ESLint-Regelsätze** (`jsx-a11y` für das Web, `react-native-a11y` für die Mobil-App) laufen bei jeder Änderung mit.
- **Komponententests** mit `axe` an den Stellen, an denen ARIA von Hand gesetzt wird, auch für den Canvas-Editor (Kontextleiste, Bereichs- und Auswahl-Leisten, Ebenen-Liste, Texteditor).
- **Browser-Test des Canvas-Editors** (Playwright, axe und ein Tastatur-Durchlauf: Sprunglink, Ebenen, Text bearbeiten, Löschen, Rückgängig) am 26. Oktober 2026, Desktop und mobile Breite, heller Modus. Der Tastatur-Durchlauf lief am 6. Dezember 2026 zwanzigmal hintereinander ohne Wiederholung grün, seit die Ebenen-Liste den Fokus auch dann hält, wenn die Auswahl erst nach dem Öffnen ankommt (Editor-Version 0.1.0-alpha.23).

- **axe-core über die Kandidat:innen-Seiten** (alle Bausteine, drei Farbvarianten, Deutschland und Österreich, 1280 und 320 Pixel) und über **alle Seiten dieser Dokumentation** (hell und dunkel, 1280 und 320 Pixel) am 7. Dezember 2026. Text auf Fotos ist für den Fall eines rein weißen Fotos gerechnet, weil axe ihn nicht entscheiden kann.

Ein **BITV-Test durch eine unabhängige Prüfstelle** hat nicht stattgefunden.

## Rechtlicher Status dieser Seite

Diese Seite ist eine **freiwillige Selbstauskunft**, keine _Erklärung zur Barrierefreiheit_ im Rechtssinn. Ob der Grünerator unter das deutsche Barrierefreiheitsstärkungsgesetz (BFSG) oder das österreichische Barrierefreiheitsgesetz (BaFG) fällt, ist noch nicht abschließend geklärt. Sobald das feststeht, wird diese Seite entsprechend umgestellt — mit den Bestandteilen, die dann verbindlich dazugehören.

Wir sagen das ausdrücklich, weil eine falsche Konformitätsaussage schlechter wäre als keine.
