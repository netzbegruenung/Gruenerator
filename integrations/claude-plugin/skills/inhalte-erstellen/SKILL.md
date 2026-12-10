---
name: inhalte-erstellen
description: Im Grünerator-Konto etwas anlegen oder ändern, statt es nur in den Chat zu schreiben. Für „Mach daraus ein Dokument / eine Präsentation / eine Tabelle“, „Leg ein Aufgabenboard für den Wahlkampf an“, „Erstelle ein Sharepic zu …“, „Ändere in meinem Dokument …“, „Leg das ins Projekt …“ und „Richte eine wöchentliche Aufgabe ein, die …“.
---

# Inhalte im Grünerator anlegen und ändern

Alles, was diese Werkzeuge anlegen, landet im Grünerator-Konto der angemeldeten Person und ist dort weiter bearbeitbar. Nenne nach jedem Anlegen den Link aus dem Ergebnis.

## Neu anlegen

- **Dokument, Tabelle, Präsentation:** `create_document` mit `kind` (`document`, `sheet`, `presentation`) und einem `prompt`, der alle Inhalte, Fakten und Zahlen enthält, die vorkommen sollen. Was im Gespräch erarbeitet wurde, gehört vollständig in den `prompt`, das Werkzeug sieht den Chat nicht.
- **Aufgabenboard:** `create_board` mit Thema, Aufgaben und gewünschten Spalten.
- **Sharepic:** `create_sharepic` mit dem `auftrag` (Thema, Kernaussage, alle Fakten, die draufstehen sollen). Das Sharepic erscheint als Widget; dort wird es gezeichnet, geprüft und mit einem Klick gespeichert. Eine Größe (`4:5`, `1:1`, `9:16` …) gibst du nur an, wenn die Person eine nennt.
- **Im Projekt:** `create_document` und `create_board` nehmen `groupId` oder `groupName`; dann entsteht der Inhalt direkt im Projekt und alle Mitglieder können ihn bearbeiten. Was ein Projekt mitbringt (Anweisungen, Notebooks, Rezepte, Dateien), liefert `projekt_kontext`.

## Wiederkehrende Aufgaben

`recurring_tasks_write` mit `action="create"` richtet eine Aufgabe ein, die ein Grünerator-Agent im Takt von selbst erledigt (`title`, `instruction`, `recurrence` mit `frequency`, `hour`, `minute`). Auch das fragt zuerst zurück. Welche Aufgaben schon laufen, zeigt `recurring_tasks`.

## Vorhandenes ändern

1. Den Inhalt finden: `find_content` (Suche über alle eigenen Inhalte) oder `documents` mit `action="list"`.
2. Bei Dokumenten erst lesen: `read_artifact` mit `id` und `kind` (`doc`, `sheet`, `presentation`; folgt aus dem Link des Treffers).
3. `edit_artifact` mit der Änderung in den Worten der Person. Dokumente ändert es in zwei Schritten: der erste Aufruf schreibt nichts und zeigt die geplanten Ersetzungen. Zeig sie der Person und rufe erst nach ihrer Zustimmung mit `confirm=true` und den unveränderten `ersetzungen` erneut auf.

## Zweistufige Aktionen

Löschen, Teilen, Beitreten und Beiträge in Projekten fragen zuerst zurück: ohne `confirm=true` passiert nichts, und das Ergebnis beschreibt, was passieren würde. Leg diese Rückfrage der Person vor und wiederhole den Aufruf nur nach ihrem Ja. Lesende Werkzeuge heißen wie die Sache (`documents`, `notebooks`, `groups`), schreibende tragen `_write`, löschende `_delete`.
