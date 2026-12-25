---
sidebar_label: 'Grüne Wolke einbinden'
laender: [de, at]
sidebar_position: 2
tags: [konnektoren, dateien]
description: 'Einen Ordner aus der Grünen Wolke oder einer anderen Nextcloud verbinden, Dateien im Chat nutzen, dort ablegen und aufräumen lassen.'
---

# Wie binde ich die Grüne Wolke ein?

Verbinde einen Ordner aus der Grünen Wolke, damit du seine Dateien im Chat verwenden oder in ein Notebook importieren kannst. Der Grünerator liest die Dateien über einen Freigabe-Link. Wenn du es erlaubst, legt er dort auch Dateien ab und räumt den Ordner auf.

Das klappt mit jeder Nextcloud, nicht nur mit der Grünen Wolke: Der Freigabe-Link deiner Nextcloud funktioniert genauso.

## Was du benötigst

Du brauchst im Browser Zugang zur [Grünen Wolke](https://wolke.netzbegruenung.de/) und die Berechtigung, den gewünschten Ordner freizugeben.

## Schritt-für-Schritt Anleitung

### Schritt 1: Ordner auswählen

Melde dich in der Grünen Wolke an und wähle den Ordner aus, dessen Inhalte du im Grünerator nutzen möchtest.

![Ordnerauswahl in der Grünen Wolke mit der Aktion „Teilen“ rechts neben dem Ordner](/assets/images/wolke-tutorial/step2.png)

### Schritt 2: Öffentlichen Link erstellen

**Prüfe vor der Freigabe, wer den Ordner öffnen darf.** Ein öffentlicher Freigabe-Link funktioniert ohne Wolke-Konto. Ohne Passwort kann jede Person mit dem Link auf den Ordner zugreifen. Schütze den Link mit einem Passwort, wenn der Zugriff zusätzlich abgesichert sein soll.

1. Öffne am gewählten Ordner **Teilen** und wähle **Öffentlichen Link erstellen**.
2. Wähle **Nur anzeigen**. Soll der Grünerator dort auch ablegen und aufräumen, wähle **Bearbeiten erlauben** (siehe [unten](#ablegen-und-umsortieren-erlauben)).

![Teilen-Dialog der Grünen Wolke mit der Option „Öffentlichen Link erstellen“](/assets/images/wolke-tutorial/step5.png)

### Schritt 3: Link kopieren und verwenden

1. Kopiere den Freigabe-Link und öffne im Grünerator **Einstellungen → Wolke & Grüne Tools**. Wähle dort **Ordner verbinden**.
2. Füge den Link ein. Der Grünerator prüft ihn sofort und sagt dir, ob er den Ordner findet. Bei einer geschützten Freigabe trägst du zusätzlich das Passwort ein. Den Namen des Ordners übernimmt er aus der Wolke, du kannst ihn ändern.
3. Wähle **Verbinden**. Der Ordner erscheint anschließend unter **Grüne Wolke**.

### Ordner verwalten

Ein Klick auf den Ordner zeigt seine Dateien. Alles andere steht im Menü mit den drei Punkten: umbenennen, mit Projekten teilen, Passwort ändern, Verbindung prüfen und trennen. Beim Trennen bleiben die Dateien in der Wolke. Hast du dich vertan, holst du den Ordner direkt danach mit **Rückgängig** samt allen Einstellungen zurück.

## Wichtige Hinweise

Die Verbindung dient zum Lesen. Schreiben ist für jeden Ordner aus, bis du es einschaltest. Wenn du den Freigabe-Link in der Grünen Wolke deaktivierst oder er abläuft, endet der Zugriff über diesen Link.

## Wenn etwas nicht klappt

- **Der Grünerator fragt nach dem Passwort.** Gib das Passwort der Ordnerfreigabe ein. Wenn es abgewiesen wird, prüfe es in der Wolke unter **Teilen**.
- **Der Link ist abgelaufen oder der Ordner fehlt.** Prüfe zuerst, ob der Ordner und die Freigabe in der Wolke noch vorhanden sind. Ist die Freigabe abgelaufen oder gelöscht, erstelle einen neuen Link und wähle am Ordner **Erneuern**. Name, Rechte und Projekte bleiben dabei erhalten.
- **Der Link erlaubt nur Uploads oder zeigt auf eine einzelne Datei.** Erstelle für den Ordner einen Freigabe-Link mit **Nur anzeigen**. **Dateien ablegen** ist eine reine Upload-Freigabe.

## Ablegen und umsortieren erlauben

Der Grünerator kann in einem verbundenen Ordner neue Ordner anlegen, Dokumente und Sharepics ablegen, Dateien umbenennen und verschieben. Dafür braucht es zwei Dinge:

1. Der Ordner ist in der Nextcloud mit **Bearbeiten erlauben** geteilt. Hast du ihn mit **Nur anzeigen** verbunden, ändere die Freigabe in der Nextcloud.
2. Unter **Einstellungen → Wolke & Grüne Tools** stellst du den Ordner in der Spalte **Grünerator darf** auf **Lesen und ablegen**. Erlaubt der Link kein Bearbeiten, ist die Auswahl gesperrt und nennt den Grund.

Danach gilt:

- **Neues entsteht direkt.** Ordner und Dateien legt der Grünerator ohne Rückfrage an. Ist ein Dateiname schon vergeben, bekommt die neue Datei eine Nummer, zum Beispiel „Pressemitteilung (2).docx“.
- **Umbenennen und Verschieben fragt vorher.** Du siehst eine Karte mit allen geplanten Schritten und bestätigst sie selbst. Ein Aufräumen mit vielen Schritten ist eine Karte, nicht viele.
- **Gelöscht und überschrieben wird nie.** Was weg soll, löschst du selbst in der Nextcloud.
- **Nur deine eigenen Verbindungen.** Ordner, die andere mit deinem Projekt geteilt haben, bleiben auch mit der Erlaubnis lesend.

Dokumente landen als Word-Datei (.docx), Sharepics als PNG, je Seite eine Datei.

## Im Chat

Frag zum Beispiel „Was liegt im Wolke-Ordner Anträge?“ oder „Such in meiner Wolke nach der Datei zum Parteitag“. Der Grünerator sucht auch im Inhalt der Dateien: „In welchem Protokoll steht etwas zum Radweg?“ Er geht dabei bis zu acht Ordnerebenen tief und durchsucht je Suche bis zu 50 Dateien, die neuesten zuerst. Bei größeren Ordnern sagt er dir, was er ausgelassen hat, und du kannst die Suche auf einen Unterordner eingrenzen. Gescannte PDFs und Fotos findet diese Suche nicht, weil sie dafür erst eine Texterkennung bräuchte. Wenn du in einem Ordner oft suchst, lege aus ihm ein Notebook an: Dort wird jede Datei einmal gelesen, auch Scans, und die Suche geht über alles. Mit eingeschaltetem Ablegen geht auch „Leg das Dokument im Ordner Presse ab“ oder „Schau dir die Ordnerstruktur an und räum sie auf“. Das Rezept `@wolke-ablage` sorgt dafür, dass der Grünerator erst die Struktur ansieht, dann einen Vorschlag macht und ihn erst nach deiner Bestätigung umsetzt. Wenn du eine bestimmte Datei selbst auswählen willst, öffne die Dateiauswahl mit `@wolke`.

Du kannst einen Freigabe-Link auch in eine Chat-Nachricht einfügen oder mit `@link` anhängen. Der Chat prüft den Link und fragt vor dem Hinzufügen nach. Nutze bei geschützten Freigaben das Passwortfeld in den Einstellungen.

## In Claude, ChatGPT und anderen KI-Apps

Wenn du den [Grünerator mit einem KI-Chat verbunden](./gruenerator-mit-ki-chat-verbinden.md) hast, kann dieser deine Wolke-Ordner lesen. Das ist für jeden Ordner erst einmal aus. Schalte es unter **Einstellungen → Wolke & Grüne Tools** in der Spalte **KI-Apps** ein, auf dem Handy mit **Auch für andere KI-Apps**. Danach kann die KI-App den Ordner durchsehen, Dateien suchen und ihren Text lesen. Steht der Ordner zusätzlich auf **Lesen und ablegen**, kann sie dort auch ablegen, umbenennen und verschieben. Umbenennen und Verschieben fragt sie vorher bei dir nach. Löschen kann sie nichts. Das Vorgehen dafür steht für die KI-App im Prompt `wolke-ablage`. Ordner, die andere mit deinem Projekt geteilt haben, bleiben für KI-Apps gesperrt.

Bedenke, dass der Text der gelesenen Dateien an den Anbieter der KI-App geht. Schalte den Zugriff deshalb nur für Ordner ein, deren Inhalt dort hin darf.

## Weitere Tipps für die Nutzung

Ein eigener Ordner mit den Dateien für eine Aufgabe hält die Freigabe überschaubar. Mit aussagekräftigen Dateinamen findest du die Unterlagen später im Chat oder beim Notebook-Import leichter wieder.

## Weiterlesen

- [Einen Wolke-Ordner mit einem Notebook verbinden](../notebooks/eigenes-notebook-erstellen.mdx#weitere-quellen-einbinden)
- [Dateien im Chat anhängen](/docs/guides/chat/texte-im-chat-schreiben#dateien-anhaengen)
