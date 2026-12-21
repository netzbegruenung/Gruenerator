---
sidebar_label: 'Grüne Wolke einbinden'
laender: [de, at]
sidebar_position: 2
tags: [konnektoren, dateien]
description: 'Einen Wolke-Ordner zum Lesen verbinden, Dateien im Chat nutzen und den Zugriff verwalten.'
---

# Wie binde ich die Grüne Wolke ein?

Verbinde einen Ordner aus der Grünen Wolke, damit du seine Dateien im Chat verwenden oder in ein Notebook importieren kannst. Der Grünerator liest die Dateien über einen Freigabe-Link.

## Was du benötigst

Du brauchst im Browser Zugang zur [Grünen Wolke](https://wolke.netzbegruenung.de/) und die Berechtigung, den gewünschten Ordner freizugeben.

## Schritt-für-Schritt Anleitung

### Schritt 1: Ordner auswählen

Melde dich in der Grünen Wolke an und wähle den Ordner aus, dessen Inhalte du im Grünerator nutzen möchtest.

![Ordnerauswahl in der Grünen Wolke mit der Aktion „Teilen“ rechts neben dem Ordner](/assets/images/wolke-tutorial/step2.png)

### Schritt 2: Öffentlichen Link erstellen

**Prüfe vor der Freigabe, wer den Ordner öffnen darf.** Ein öffentlicher Freigabe-Link funktioniert ohne Wolke-Konto. Ohne Passwort kann jede Person mit dem Link auf den Ordner zugreifen. Schütze den Link mit einem Passwort, wenn der Zugriff zusätzlich abgesichert sein soll.

1. Öffne am gewählten Ordner **Teilen** und wähle **Öffentlichen Link erstellen**.
2. Wähle **Nur anzeigen**.

![Teilen-Dialog der Grünen Wolke mit der Option „Öffentlichen Link erstellen“](/assets/images/wolke-tutorial/step5.png)

### Schritt 3: Link kopieren und verwenden

1. Kopiere den Freigabe-Link und öffne im Grünerator **Einstellungen → Wolke & Grüne Tools**. Beim ersten Ordner wählst du **Einrichtung starten** und gehst mit **Weiter** bis zum Feld **Wolke-Link**. Wenn du bereits einen Ordner verbunden hast, wähle **Hinzufügen**.
2. Füge den Link ein. Bei einer geschützten Freigabe trägst du das Passwort im Passwortfeld ein. Du kannst dem Ordner optional eine Bezeichnung geben.
3. Wähle **Verbinden** oder im manuellen Formular **Hinzufügen**. Die Verbindung erscheint anschließend unter **Grüne Wolke**.

## Wichtige Hinweise

Die Verbindung dient zum Lesen. Wenn du den Freigabe-Link in der Grünen Wolke deaktivierst oder er abläuft, endet der Zugriff über diesen Link.

## Wenn etwas nicht klappt

- **Der Grünerator fragt nach dem Passwort.** Gib das Passwort der Ordnerfreigabe ein. Wenn es abgewiesen wird, prüfe es in der Wolke unter **Teilen**.
- **Der Link ist abgelaufen oder der Ordner fehlt.** Prüfe zuerst, ob der Ordner und die Freigabe in der Wolke noch vorhanden sind. Ist die Freigabe abgelaufen oder gelöscht, erstelle einen neuen Link und verbinde ihn erneut.
- **Der Link erlaubt nur Uploads oder zeigt auf eine einzelne Datei.** Erstelle für den Ordner einen Freigabe-Link mit **Nur anzeigen**. **Dateien ablegen** ist eine reine Upload-Freigabe.

## Im Chat

Frag zum Beispiel „Was liegt im Wolke-Ordner Anträge?“ oder „Such in meiner Wolke nach der Datei zum Parteitag“. Wenn du eine bestimmte Datei selbst auswählen willst, öffne die Dateiauswahl mit `@wolke`.

Du kannst einen Freigabe-Link auch in eine Chat-Nachricht einfügen oder mit `@link` anhängen. Der Chat prüft den Link und fragt vor dem Hinzufügen nach. Nutze bei geschützten Freigaben das Passwortfeld in den Einstellungen.

## In Claude, ChatGPT und anderen KI-Apps

Wenn du den [Grünerator mit einem KI-Chat verbunden](./gruenerator-mit-ki-chat-verbinden.md) hast, kann dieser deine Wolke-Ordner lesen. Das ist für jeden Ordner erst einmal aus. Schalte es unter **Einstellungen → Wolke & Grüne Tools** an der Verbindung mit **Über MCP abrufbar** ein. Danach kann die KI-App den Ordner durchsehen, Dateien suchen und ihren Text lesen. Ändern oder löschen kann sie nichts. Ordner, die andere mit deinem Projekt geteilt haben, bleiben für KI-Apps gesperrt.

Bedenke, dass der Text der gelesenen Dateien an den Anbieter der KI-App geht. Schalte den Zugriff deshalb nur für Ordner ein, deren Inhalt dort hin darf.

## Weitere Tipps für die Nutzung

Ein eigener Ordner mit den Dateien für eine Aufgabe hält die Freigabe überschaubar. Mit aussagekräftigen Dateinamen findest du die Unterlagen später im Chat oder beim Notebook-Import leichter wieder.

## Weiterlesen

- [Einen Wolke-Ordner mit einem Notebook verbinden](../notebooks/eigenes-notebook-erstellen.md#weitere-quellen-einbinden)
- [Dateien im Chat anhängen](/docs/guides/chat/texte-im-chat-schreiben#dateien-anhaengen)
